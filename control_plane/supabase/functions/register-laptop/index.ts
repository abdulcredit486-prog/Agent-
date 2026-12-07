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
    const user_id = body.user_id as string | undefined;
    const hostname = body.hostname as string | undefined;
    const label = (body.label as string | undefined) ?? null;
    const role = (body.role as string | undefined) ?? null;
    const agent_handle = (body.agent_handle as string | undefined) ?? null;
    const mcp_session_id = (body.mcp_session_id as string | undefined) ?? null;

    if (!user_id || !hostname) {
      return errorResponse("user_id and hostname are required");
    }

    const client = serviceClient();
    const now = new Date().toISOString();

    const { data: laptop, error: lapErr } = await client
      .from(T.laptops)
      .upsert(
        {
          user_id,
          hostname,
          label,
          last_seen_at: now,
        },
        { onConflict: "user_id,hostname" },
      )
      .select("*")
      .single();
    if (lapErr) return errorResponse(lapErr.message, 500);

    const { data: session, error: sessErr } = await client
      .from(T.sessions)
      .insert({
        laptop_id: laptop.id,
        user_id,
        agent_handle,
        mcp_session_id,
        role,
        started_at: now,
        last_heartbeat_at: now,
      })
      .select("*")
      .single();
    if (sessErr) return errorResponse(sessErr.message, 500);

    await writeAudit(client, {
      actor_user_id: user_id,
      actor_handle: agent_handle,
      action: "laptop.register",
      resource_type: "laptop",
      resource_id: laptop.id,
      payload: { hostname, session_id: session.id },
    });

    return jsonResponse({ laptop, session }, 201);
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, 401);
    return errorResponse(err instanceof Error ? err.message : "unknown error", 500);
  }
});
