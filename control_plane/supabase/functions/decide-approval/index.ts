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
    const approval_id = body.approval_id as string | undefined;
    const status = body.status as string | undefined;
    const approver_user_id = (body.approver_user_id as string | undefined) ?? null;
    const reason = (body.reason as string | undefined) ?? "";

    if (!approval_id) return errorResponse("approval_id is required");
    if (status !== "approved" && status !== "rejected") {
      return errorResponse("status must be approved or rejected");
    }

    const client = serviceClient();
    const { data: existing, error: getErr } = await client
      .from(T.approvals)
      .select("*")
      .eq("id", approval_id)
      .maybeSingle();
    if (getErr) return errorResponse(getErr.message, 500);
    if (!existing) return errorResponse("approval not found", 404);
    if (existing.status !== "pending") {
      return errorResponse(`approval already ${existing.status}`, 409);
    }

    const decided_at = new Date().toISOString();
    const { data, error } = await client
      .from(T.approvals)
      .update({
        status,
        approver_user_id,
        reason: reason || existing.reason,
        decided_at,
      })
      .eq("id", approval_id)
      .select("*")
      .single();
    if (error) return errorResponse(error.message, 500);

    // If approved and linked to a claimed/open task that was waiting, leave task as done;
    // if rejected and task still open/claimed, mark blocked.
    if (existing.task_id && status === "rejected") {
      await client
        .from(T.tasks)
        .update({ status: "blocked" })
        .eq("id", existing.task_id)
        .in("status", ["open", "claimed", "blocked"]);
    }

    if (existing.assignment_id && status === "approved") {
      await client
        .from(T.assignments)
        .update({ status: "active" })
        .eq("id", existing.assignment_id)
        .eq("status", "draft");
    }

    await writeAudit(client, {
      actor_user_id: approver_user_id,
      actor_handle: (body.actor_handle as string | undefined) ?? null,
      action: `approval.${status}`,
      resource_type: "approval",
      resource_id: approval_id,
      payload: { task_id: existing.task_id, assignment_id: existing.assignment_id },
    });

    return jsonResponse({ item: data });
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
