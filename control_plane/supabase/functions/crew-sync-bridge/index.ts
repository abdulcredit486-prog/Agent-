import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  AuthError,
  requireAuthHeader,
  serviceClient,
  writeAudit,
  T,
} from "../_shared/supabase.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

type CrewTask = {
  id: string;
  key: string;
  title: string;
  description: string | null;
  status: string;
  claimed_by: string | null;
  result: string | null;
  updated_at: string;
};

function mapStatus(crewStatus: string): string {
  const s = (crewStatus || "").toLowerCase();
  if (["open", "todo", "ready"].includes(s)) return "open";
  if (["claimed", "in_progress", "running"].includes(s)) return "claimed";
  if (["done", "completed"].includes(s)) return "done";
  if (["cancelled", "canceled"].includes(s)) return "cancelled";
  if (["blocked"].includes(s)) return "blocked";
  return "open";
}

function publicClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function resolveControlUserId(
  control: ReturnType<typeof serviceClient>,
  crew: ReturnType<typeof publicClient>,
  claimedBy: string | null,
): Promise<string | null> {
  if (!claimedBy) return null;

  const { data: agent } = await crew
    .from("agents")
    .select("id, name, display_name")
    .eq("id", claimedBy)
    .maybeSingle();

  const handle = agent?.name;
  if (handle) {
    const { data: user } = await control
      .from(T.users)
      .select("id")
      .eq("agent_handle", handle)
      .maybeSingle();
    if (user?.id) return user.id;
  }

  // Fallback: human with matching primary_role name
  if (handle) {
    const { data: human } = await control
      .from(T.users)
      .select("id")
      .eq("kind", "human")
      .eq("primary_role", handle)
      .maybeSingle();
    if (human?.id) return human.id;
  }

  return null;
}

async function syncOne(
  control: ReturnType<typeof serviceClient>,
  crew: ReturnType<typeof publicClient>,
  task: CrewTask,
) {
  const status = mapStatus(task.status);
  const claimedBy = await resolveControlUserId(control, crew, task.claimed_by);

  const { data: existingLink } = await control
    .from(T.crew_task_links)
    .select("*")
    .eq("crew_task_id", task.id)
    .maybeSingle();

  let controlTaskId = existingLink?.control_task_id as string | undefined;

  if (!controlTaskId) {
    const { data: byKey } = await control
      .from(T.tasks)
      .select("id")
      .eq("key", task.key)
      .maybeSingle();
    controlTaskId = byKey?.id;
  }

  const payload = {
    key: task.key,
    title: task.title,
    description: task.description ?? "",
    status,
    claimed_by: claimedBy,
    completed_at: status === "done" ? new Date().toISOString() : null,
  };

  let controlTask;
  if (controlTaskId) {
    const { data, error } = await control
      .from(T.tasks)
      .update(payload)
      .eq("id", controlTaskId)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    controlTask = data;
  } else {
    const { data, error } = await control
      .from(T.tasks)
      .insert(payload)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    controlTask = data;
    controlTaskId = data.id;
  }

  const { error: linkErr } = await control.from(T.crew_task_links).upsert({
    crew_task_id: task.id,
    control_task_id: controlTaskId,
    crew_key: task.key,
    last_synced_at: new Date().toISOString(),
    last_crew_status: task.status,
  });
  if (linkErr) throw new Error(linkErr.message);

  // When a crew task completes, open a PENDING gate for the admin SPA.
  // Never auto-approve — only a PO/admin clicking Decide in the dashboard can.
  if (status === "done" && controlTask?.assignment_id) {
    const { data: openGate } = await control
      .from(T.approvals)
      .select("id, status")
      .eq("task_id", controlTaskId)
      .in("status", ["pending", "held"])
      .limit(1)
      .maybeSingle();

    if (!openGate) {
      const { data: appr, error: apprErr } = await control
        .from(T.approvals)
        .insert({
          task_id: controlTaskId,
          assignment_id: controlTask.assignment_id,
          requested_by: claimedBy,
          status: "pending",
          reason: task.result
            ? `Agent completed: ${task.result}`
            : `Crew task ${task.key} completed — awaiting admin decision`,
        })
        .select("id")
        .single();
      if (apprErr) {
        console.error("pending approval insert failed", apprErr);
      } else {
        await writeAudit(control, {
          actor_handle: "edge:crew-sync-bridge",
          action: "approval.request",
          resource_type: "approval",
          resource_id: appr.id,
          payload: {
            task_id: controlTaskId,
            crew_key: task.key,
            pending_only: true,
            auto_approved: false,
          },
        });
      }
    }
  }

  await writeAudit(control, {
    actor_handle: "edge:crew-sync-bridge",
    action: "crew.sync",
    resource_type: "task",
    resource_id: controlTaskId,
    payload: {
      crew_task_id: task.id,
      crew_key: task.key,
      crew_status: task.status,
      mapped_status: status,
      result: task.result,
    },
  });

  return controlTask;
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
    const key = body.key as string | undefined;
    const crew_task_id = body.crew_task_id as string | undefined;
    const limit = Math.min(Number(body.limit ?? 50), 200);

    const control = serviceClient();
    const crew = publicClient();

    let query = crew.from("tasks").select(
      "id, key, title, description, status, claimed_by, result, updated_at",
    );

    if (crew_task_id) query = query.eq("id", crew_task_id);
    else if (key) query = query.eq("key", key);
    else query = query.order("updated_at", { ascending: false }).limit(limit);

    const { data: tasks, error } = await query;
    if (error) return errorResponse(error.message, 500);
    if (!tasks?.length) {
      return jsonResponse({ synced: [], count: 0, message: "no crew tasks matched" });
    }

    const synced = [];
    for (const task of tasks as CrewTask[]) {
      synced.push(await syncOne(control, crew, task));
    }

    return jsonResponse({ synced, count: synced.length });
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
