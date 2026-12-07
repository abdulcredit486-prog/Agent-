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
    const task_id = (body.task_id as string | undefined) ?? null;
    const assignment_id = (body.assignment_id as string | undefined) ?? null;
    const requested_by = (body.requested_by as string | undefined) ?? null;
    const reason = (body.reason as string | undefined) ?? "";

    if (!task_id && !assignment_id) {
      return errorResponse("task_id or assignment_id is required");
    }

    const client = serviceClient();
    const { data, error } = await client
      .from(T.approvals)
      .insert({
        task_id,
        assignment_id,
        requested_by,
        status: "pending",
        reason,
      })
      .select("*")
      .single();
    if (error) return errorResponse(error.message, 500);

    await writeAudit(client, {
      actor_user_id: requested_by,
      actor_handle: (body.actor_handle as string | undefined) ?? null,
      action: "approval.request",
      resource_type: "approval",
      resource_id: data.id,
      payload: { task_id, assignment_id },
    });

    return jsonResponse({ item: data }, 201);
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
