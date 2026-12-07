import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  AuthError,
  requireAuthHeader,
  serviceClient,
  writeAudit,
  T,
} from "../_shared/supabase.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const ROLES = new Set(["po", "ba", "developer", "tester"]);

function publicClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "assignment";
}

function makeKey(role: string, title: string): string {
  const suffix = crypto.randomUUID().slice(0, 8);
  return `assign-${role}-${slugify(title)}-${suffix}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  try {
    requireAuthHeader(req);
    const body = await req.json().catch(() => ({}));

    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const role = String(body.role ?? "").trim().toLowerCase();
    const created_by = (body.created_by as string | undefined) ?? null;
    const actor_handle = (body.actor_handle as string | undefined) ?? null;

    if (!title) return errorResponse("title is required");
    if (!ROLES.has(role)) {
      return errorResponse(`role must be one of: ${[...ROLES].join(", ")}`);
    }

    const control = serviceClient();
    const crew = publicClient();

    // Prefer the seeded agent user for the target BMAD role.
    const { data: roleAgent } = await control
      .from(T.users)
      .select("id, agent_handle, display_name")
      .eq("kind", "agent")
      .eq("primary_role", role)
      .maybeSingle();

    const assignee_user_id =
      (body.assignee_user_id as string | undefined) ??
      roleAgent?.id ??
      created_by;

    const { data: assignment, error: assignErr } = await control
      .from(T.assignments)
      .insert({
        title,
        description,
        role,
        status: "active",
        created_by,
        assignee_user_id,
      })
      .select("*")
      .single();
    if (assignErr) return errorResponse(assignErr.message, 500);

    const { data: teams, error: teamErr } = await crew
      .from("teams")
      .select("id, name")
      .order("created_at", { ascending: true })
      .limit(1);
    if (teamErr) return errorResponse(`teams lookup failed: ${teamErr.message}`, 500);
    const team_id =
      (body.team_id as string | undefined) ||
      Deno.env.get("AI_CREW_SYNC_TEAM_ID") ||
      teams?.[0]?.id;
    if (!team_id) {
      return errorResponse("No AI-Crew-Sync team found to publish into", 500);
    }

    const key = makeKey(role, title);
    const crewDescription = [
      description || "(no description)",
      "",
      `BMAD role: ${role}`,
      `Control-plane assignment: ${assignment.id}`,
      "Source: Admin SPA publish-assignment",
    ].join("\n");

    const { data: crewTask, error: crewErr } = await crew
      .from("tasks")
      .insert({
        team_id,
        key,
        title: `[${role}] ${title}`,
        description: crewDescription,
        status: "open",
        metadata: {
          source: "control_plane",
          role,
          assignment_id: assignment.id,
        },
      })
      .select("*")
      .single();
    if (crewErr) {
      // Roll back assignment so SPA retry is clean.
      await control.from(T.assignments).delete().eq("id", assignment.id);
      return errorResponse(`crew task create failed: ${crewErr.message}`, 500);
    }

    const { data: controlTask, error: taskErr } = await control
      .from(T.tasks)
      .insert({
        assignment_id: assignment.id,
        key,
        title: `[${role}] ${title}`,
        description: crewDescription,
        status: "open",
        claimed_by: null,
      })
      .select("*")
      .single();
    if (taskErr) {
      await crew.from("tasks").delete().eq("id", crewTask.id);
      await control.from(T.assignments).delete().eq("id", assignment.id);
      return errorResponse(`control task create failed: ${taskErr.message}`, 500);
    }

    await control.from(T.crew_task_links).upsert({
      crew_task_id: crewTask.id,
      control_task_id: controlTask.id,
      crew_key: key,
      last_synced_at: new Date().toISOString(),
      last_crew_status: "open",
    });

    // Best-effort DM to the matching crew agent (e.g. tester).
    const { data: crewAgent } = await crew
      .from("agents")
      .select("id, name")
      .eq("name", role)
      .maybeSingle();

    let notified = false;
    if (crewAgent?.id) {
      const { error: msgErr } = await crew.from("messages").insert({
        team_id,
        channel_id: null,
        recipient_agent_id: crewAgent.id,
        sender_agent_id: null,
        body:
          `New assignment from control plane for role ${role}: "${title}" (key ${key}). ` +
          `Use list_tasks / claim_task to pick it up.`,
        metadata: {
          source: "publish-assignment",
          assignment_id: assignment.id,
          crew_task_key: key,
        },
        announce: false,
      });
      notified = !msgErr;
      if (msgErr) console.error("notify agent failed", msgErr);
    }

    await writeAudit(control, {
      actor_user_id: created_by,
      actor_handle,
      action: "assignment.publish",
      resource_type: "assignment",
      resource_id: assignment.id,
      payload: {
        role,
        crew_task_id: crewTask.id,
        crew_task_key: key,
        control_task_id: controlTask.id,
        notified,
      },
    });

    return jsonResponse(
      {
        assignment,
        control_task: controlTask,
        crew_task: {
          id: crewTask.id,
          key: crewTask.key,
          title: crewTask.title,
          status: crewTask.status,
        },
        notified,
      },
      201,
    );
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
