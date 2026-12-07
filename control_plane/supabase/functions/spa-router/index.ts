import { corsHeaders } from "../_shared/cors.ts";

/**
 * Helper endpoint for dashboard URLs.
 *
 * Note: Supabase Storage and Edge gateways force text/plain + CSP sandbox on
 * HTML responses, so a browser cannot reliably run the SPA from these URLs.
 * Prefer local Vite: `npm run dev` in control_plane/admin_dashboard.
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  if (!supabaseUrl) {
    return new Response("SUPABASE_URL missing", { status: 500 });
  }

  const storageBase =
    `${supabaseUrl}/storage/v1/object/public/admin-dashboard`;
  const indexUrl = `${storageBase}/index.html`;

  const accept = req.headers.get("accept") || "";
  const wantsHtml =
    req.method === "GET" &&
    (accept.includes("text/html") || accept.includes("*/*") || accept === "");

  if (!wantsHtml) {
    return new Response(
      JSON.stringify({
        dashboard_url: `${supabaseUrl}/functions/v1/spa-router`,
        storage_index_url: indexUrl,
        note: "Open dashboard_url in a browser. Storage index.html may be text/plain.",
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }

  const upstream = await fetch(indexUrl);
  if (!upstream.ok) {
    return new Response(`Failed to load SPA (${upstream.status})`, {
      status: 502,
      headers: corsHeaders,
    });
  }

  let html = await upstream.text();
  // Point relative Vite assets at the Storage public bucket.
  html = html
    .replaceAll('src="./assets/', `src="${storageBase}/assets/`)
    .replaceAll('href="./assets/', `href="${storageBase}/assets/`)
    .replaceAll("src=\"./assets/", `src="${storageBase}/assets/`)
    .replaceAll("href=\"./assets/", `href="${storageBase}/assets/`);

  return new Response(html, {
    headers: {
      ...corsHeaders,
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
    },
  });
});
