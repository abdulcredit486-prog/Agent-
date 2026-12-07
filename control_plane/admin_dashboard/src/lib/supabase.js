import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const envConfigured = Boolean(
  url &&
    anon &&
    !String(url).includes("YOUR_PROJECT") &&
    !String(anon).includes("your-anon-key"),
);

if (!envConfigured) {
  console.error(
    "Admin dashboard env is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify Site environment variables (or local control_plane/admin_dashboard/.env), then rebuild.",
  );
}

// Avoid createClient("", "") which crashes the SPA to a blank page.
export const supabase = envConfigured
  ? createClient(url, anon, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export const FUNCTIONS = envConfigured ? `${url}/functions/v1` : "";

export async function invokeFunction(name, body, accessToken) {
  if (!envConfigured) {
    throw new Error("Supabase env is not configured for this build.");
  }
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    apikey: anon,
    "Content-Type": "application/json",
  };
  // Marks real Admin SPA calls so developer curl/tool scripts cannot decide-approval.
  if (name === "decide-approval") {
    headers["X-BMAD-Dashboard"] = "1";
  }
  const res = await fetch(`${FUNCTIONS}/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Function ${name} failed (${res.status})`);
  }
  return data;
}
