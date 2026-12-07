import { corsHeaders, errorResponse, jsonResponse } from "../_shared/cors.ts";
import {
  AuthError,
  requireAuthHeader,
  serviceClient,
} from "../_shared/supabase.ts";
import {
  BMAD_ROLES,
  BmadRole,
  publishAssignmentToCrew,
} from "../_shared/publish.ts";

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
    const role = String(body.role ?? "").trim().toLowerCase() as BmadRole;
    const created_by = (body.created_by as string | undefined) ?? null;
    const actor_handle = (body.actor_handle as string | undefined) ?? null;

    if (!title) return errorResponse("title is required");
    if (!BMAD_ROLES.includes(role)) {
      return errorResponse(`role must be one of: ${BMAD_ROLES.join(", ")}`);
    }

    const control = serviceClient();
    const result = await publishAssignmentToCrew(control, {
      title,
      description,
      role,
      created_by,
      actor_handle,
      assignee_user_id: (body.assignee_user_id as string | undefined) ?? null,
      team_id: (body.team_id as string | undefined) ?? null,
    });

    return jsonResponse(result, 201);
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
