import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { T, writeAudit, ControlClient } from "./supabase.ts";

export const BMAD_ROLES = ["po", "ba", "developer", "tester"] as const;
export type BmadRole = (typeof BMAD_ROLES)[number];

/** Default BMAD handoff chain after an approval. */
export const NEXT_ROLE: Record<BmadRole, BmadRole | null> = {
  po: "ba",
  ba: "developer",
  developer: "tester",
  tester: null,
};

export function publicClient(): SupabaseClient {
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

export function makeAssignmentKey(role: string, title: string): string {
  const suffix = crypto.randomUUID().slice(0, 8);
  return `assign-${role}-${slugify(title)}-${suffix}`;
}

export type PublishInput = {
  title: string;
  description?: string;
  role: BmadRole;
  created_by?: string | null;
  actor_handle?: string | null;
  assignee_user_id?: string | null;
  team_id?: string | null;
  /** Extra lines appended to the crew task description */
  extraDescription?: string;
  metadata?: Record<string, unknown>;
  /** Prior crew task key for lineage (stored in metadata; not a hard depends_on) */
  prior_crew_key?: string | null;
};

export type PublishResult = {
  assignment: Record<string, unknown>;
  control_task: Record<string, unknown>;
  crew_task: { id: string; key: string; title: string; status: string };
  notified: boolean;
};

export async function publishAssignmentToCrew(
  control: ControlClient,
  input: PublishInput,
): Promise<PublishResult> {
  const title = input.title.trim();
  const description = (input.description ?? "").trim();
  const role = input.role;
  if (!title) throw new Error("title is required");
  if (!BMAD_ROLES.includes(role)) throw new Error(`invalid role: ${role}`);

  const crew = publicClient();

  const { data: roleAgent } = await control
    .from(T.users)
    .select("id, agent_handle, display_name")
    .eq("kind", "agent")
    .eq("primary_role", role)
    .maybeSingle();

  const assignee_user_id =
    input.assignee_user_id ?? roleAgent?.id ?? input.created_by ?? null;

  const { data: assignment, error: assignErr } = await control
    .from(T.assignments)
    .insert({
      title,
      description,
      role,
      status: "active",
      created_by: input.created_by ?? null,
      assignee_user_id,
    })
    .select("*")
    .single();
  if (assignErr) throw new Error(assignErr.message);

  const { data: teams, error: teamErr } = await crew
    .from("teams")
    .select("id, name")
    .order("created_at", { ascending: true })
    .limit(1);
  if (teamErr) throw new Error(`teams lookup failed: ${teamErr.message}`);

  const team_id =
    input.team_id ||
    Deno.env.get("AI_CREW_SYNC_TEAM_ID") ||
    teams?.[0]?.id;
  if (!team_id) throw new Error("No AI-Crew-Sync team found to publish into");

  const key = makeAssignmentKey(role, title);
  const crewDescription = [
    description || "(no description)",
    input.extraDescription || "",
    "",
    `BMAD role: ${role}`,
    `Control-plane assignment: ${assignment.id}`,
    input.prior_crew_key ? `Prior stage task: ${input.prior_crew_key}` : "",
    "Source: control_plane publish",
  ]
    .filter(Boolean)
    .join("\n");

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
        prior_crew_key: input.prior_crew_key ?? null,
        ...(input.metadata ?? {}),
      },
    })
    .select("*")
    .single();
  if (crewErr) {
    await control.from(T.assignments).delete().eq("id", assignment.id);
    throw new Error(`crew task create failed: ${crewErr.message}`);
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
    throw new Error(`control task create failed: ${taskErr.message}`);
  }

  await control.from(T.crew_task_links).upsert({
    crew_task_id: crewTask.id,
    control_task_id: controlTask.id,
    crew_key: key,
    last_synced_at: new Date().toISOString(),
    last_crew_status: "open",
  });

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
    actor_user_id: input.created_by ?? null,
    actor_handle: input.actor_handle ?? null,
    action: "assignment.publish",
    resource_type: "assignment",
    resource_id: assignment.id as string,
    payload: {
      role,
      crew_task_id: crewTask.id,
      crew_task_key: key,
      control_task_id: controlTask.id,
      notified,
      prior_crew_key: input.prior_crew_key ?? null,
    },
  });

  return {
    assignment,
    control_task: controlTask,
    crew_task: {
      id: crewTask.id,
      key: crewTask.key,
      title: crewTask.title,
      status: crewTask.status,
    },
    notified,
  };
}
