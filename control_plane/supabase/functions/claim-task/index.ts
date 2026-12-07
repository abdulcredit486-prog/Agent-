import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  AuthError,
  requireAuthHeader,
  serviceClient,
  writeAudit,
  T,
} from "../_shared/supabase.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  try {
    requireAuthHeader(req);
    const body = await req.json();
    const task_id = body.task_id as string | undefined;
    const claimed_by = body.claimed_by as string | undefined;
    const actor_handle = (body.actor_handle as string | undefined) ?? null;

    if (!task_id || !claimed_by) {
      return errorResponse("task_id and claimed_by are required");
    }

    const client = serviceClient();

    const { data: deps, error: depsErr } = await client
      .from(T.task_dependencies)
      .select("depends_on_task_id")
      .eq("task_id", task_id);
    if (depsErr) return errorResponse(depsErr.message, 500);

    if (deps && deps.length > 0) {
      const depIds = deps.map((d) => d.depends_on_task_id);
      const { data: blockers, error: blockErr } = await client
        .from(T.tasks)
        .select("id, key, status")
        .in("id", depIds)
        .neq("status", "done");
      if (blockErr) return errorResponse(blockErr.message, 500);
      if (blockers && blockers.length > 0) {
        return errorResponse(
          `blocked by unfinished dependencies: ${blockers.map((b) => b.key).join(", ")}`,
          409,
        );
      }
    }

    const { data: existing, error: getErr } = await client
      .from(T.tasks)
      .select("*")
      .eq("id", task_id)
      .maybeSingle();
    if (getErr) return errorResponse(getErr.message, 500);
    if (!existing) return errorResponse("task not found", 404);
    if (existing.status === "done" || existing.status === "cancelled") {
      return errorResponse(`cannot claim task in status ${existing.status}`, 409);
    }
    if (existing.status === "claimed" && existing.claimed_by !== claimed_by) {
      return errorResponse("task already claimed by another user", 409);
    }

    const { data, error } = await client
      .from(T.tasks)
      .update({ status: "claimed", claimed_by })
      .eq("id", task_id)
      .select("*")
      .single();
    if (error) return errorResponse(error.message, 500);

    await writeAudit(client, {
      actor_user_id: claimed_by,
      actor_handle,
      action: "task.claim",
      resource_type: "task",
      resource_id: task_id,
      payload: { key: data.key },
    });

    return jsonResponse({ item: data });
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
