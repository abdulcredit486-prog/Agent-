import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export type ControlClient = SupabaseClient;

/**
 * Service-role client.
 * Uses public.cp_* views (PostgREST-exposed). Underlying data is control_plane.*.
 */
export function serviceClient(): ControlClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Require Authorization header (user JWT or service role). */
export function requireAuthHeader(req: Request): string {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) {
    throw new AuthError("Missing or invalid Authorization header");
  }
  return auth.slice("Bearer ".length);
}

export class AuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

export const T = {
  users: "cp_users",
  laptops: "cp_laptops",
  sessions: "cp_sessions",
  assignments: "cp_assignments",
  tasks: "cp_tasks",
  task_dependencies: "cp_task_dependencies",
  approvals: "cp_approvals",
  health: "cp_health",
  audit: "cp_audit",
  crew_task_links: "cp_crew_task_links",
} as const;

export async function writeAudit(
  client: ControlClient,
  input: {
    actor_user_id?: string | null;
    actor_handle?: string | null;
    action: string;
    resource_type: string;
    resource_id?: string | null;
    payload?: Record<string, unknown>;
  },
): Promise<void> {
  const { error } = await client.from(T.audit).insert({
    actor_user_id: input.actor_user_id ?? null,
    actor_handle: input.actor_handle ?? null,
    action: input.action,
    resource_type: input.resource_type,
    resource_id: input.resource_id ?? null,
    payload: input.payload ?? {},
  });
  if (error) {
    console.error("audit insert failed", error);
  }
}
