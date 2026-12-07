import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  AuthError,
  requireAuthHeader,
  serviceClient,
  T,
} from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  try {
    requireAuthHeader(req);
    const client = serviceClient();

    const [
      { data: openAssignments, error: aErr },
      { data: openTasks, error: tErr },
      { data: pendingApprovals, error: pErr },
      { data: degradedHealth, error: hErr },
    ] = await Promise.all([
      client.from(T.assignments).select("id, title, status, role").in("status", [
        "draft",
        "active",
      ]),
      client.from(T.tasks).select("id, key, title, status").in("status", [
        "open",
        "claimed",
        "blocked",
      ]),
      client.from(T.approvals).select("id, status, task_id, assignment_id").eq(
        "status",
        "pending",
      ),
      client.from(T.health).select("subject_type, subject_id, status").neq(
        "status",
        "ok",
      ),
    ]);

    if (aErr || tErr || pErr || hErr) {
      return errorResponse(
        aErr?.message || tErr?.message || pErr?.message || hErr?.message || "query failed",
        500,
      );
    }

    return jsonResponse({
      assignments_open: openAssignments ?? [],
      tasks_open: openTasks ?? [],
      approvals_pending: pendingApprovals ?? [],
      health_degraded: degradedHealth ?? [],
      counts: {
        assignments_open: openAssignments?.length ?? 0,
        tasks_open: openTasks?.length ?? 0,
        approvals_pending: pendingApprovals?.length ?? 0,
        health_degraded: degradedHealth?.length ?? 0,
      },
    });
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
