import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;

const looksPlaceholder =
  !url ||
  !anon ||
  String(url).includes("YOUR_PROJECT") ||
  String(anon).includes("your-anon-key");

if (looksPlaceholder) {
  console.error(
    "Admin dashboard env is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in control_plane/admin_dashboard/.env (copy from repo-root SUPABASE_URL / SUPABASE_ANON_KEY), then restart Vite.",
  );
}

export const supabase = createClient(url ?? "", anon ?? "", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

export const FUNCTIONS = `${url}/functions/v1`;

export async function invokeFunction(name, body, accessToken) {
  const res = await fetch(`${FUNCTIONS}/${name}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: anon,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Function ${name} failed (${res.status})`);
  }
  return data;
}
