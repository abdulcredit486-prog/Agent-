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
    const subject_type = body.subject_type as string | undefined;
    const subject_id = body.subject_id as string | undefined;
    const status = (body.status as string | undefined) ?? "ok";
    const detail = (body.detail as Record<string, unknown> | undefined) ?? {};

    if (!subject_type || !subject_id) {
      return errorResponse("subject_type and subject_id are required");
    }
    if (!["agent", "service", "laptop"].includes(subject_type)) {
      return errorResponse("invalid subject_type");
    }
    if (!["ok", "degraded", "down"].includes(status)) {
      return errorResponse("invalid status");
    }

    const client = serviceClient();
    const { data, error } = await client
      .from(T.health)
      .upsert(
        {
          subject_type,
          subject_id,
          status,
          detail,
          reported_at: new Date().toISOString(),
        },
        { onConflict: "subject_type,subject_id" },
      )
      .select("*")
      .single();

    if (error) return errorResponse(error.message, 500);

    await writeAudit(client, {
      actor_handle: "edge:upsert-health",
      action: "health.upsert",
      resource_type: "health",
      resource_id: data.id,
      payload: { subject_type, subject_id, status },
    });

    return jsonResponse({ item: data });
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
