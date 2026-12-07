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
    const actor_user_id = (body.actor_user_id as string | undefined) ?? null;
    const actor_handle = (body.actor_handle as string | undefined) ?? null;
    const request_approval = Boolean(body.request_approval);

    if (!task_id) return errorResponse("task_id is required");

    const client = serviceClient();
    const { data: existing, error: getErr } = await client
      .from(T.tasks)
      .select("*")
      .eq("id", task_id)
      .maybeSingle();
    if (getErr) return errorResponse(getErr.message, 500);
    if (!existing) return errorResponse("task not found", 404);
    if (existing.status === "cancelled") {
      return errorResponse("cannot complete a cancelled task", 409);
    }

    const now = new Date().toISOString();
    const { data, error } = await client
      .from(T.tasks)
      .update({ status: "done", completed_at: now })
      .eq("id", task_id)
      .select("*")
      .single();
    if (error) return errorResponse(error.message, 500);

    let approval = null;
    // Always pending only — never approve here. Admin dashboard decides.
    if (request_approval || existing.assignment_id) {
      const rawReason = String(body.reason ?? "").trim();
      const reason = rawReason && !/^approved\b/i.test(rawReason)
        ? rawReason
        : `Pending admin decision for task ${existing.key} — do not auto-approve`;

      const { data: openGate } = await client
        .from(T.approvals)
        .select("id, status")
        .eq("task_id", task_id)
        .in("status", ["pending", "held"])
        .limit(1)
        .maybeSingle();

      if (openGate) {
        approval = openGate;
      } else {
        const { data: appr, error: apprErr } = await client
          .from(T.approvals)
          .insert({
            task_id,
            assignment_id: existing.assignment_id,
            requested_by: actor_user_id,
            status: "pending",
            reason,
          })
          .select("*")
          .single();
        if (apprErr) return errorResponse(apprErr.message, 500);
        approval = appr;
        await writeAudit(client, {
          actor_user_id,
          actor_handle,
          action: "approval.request",
          resource_type: "approval",
          resource_id: appr.id,
          payload: { task_id, pending_only: true, auto_approved: false },
        });
      }
    }

    await writeAudit(client, {
      actor_user_id,
      actor_handle,
      action: "task.complete",
      resource_type: "task",
      resource_id: task_id,
      payload: { key: data.key, request_approval },
    });

    return jsonResponse({ item: data, approval });
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
