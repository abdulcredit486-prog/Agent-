const url = process.env.VITE_SUPABASE_URL || "";
const anon = process.env.VITE_SUPABASE_ANON_KEY || "";

const bad =
  !url ||
  !anon ||
  url.includes("YOUR_PROJECT") ||
  anon.includes("your-anon-key");

if (bad) {
  console.error(`
Missing Supabase build env.

Set these Netlify Site environment variables (Build scope), then redeploy:
  VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
  VITE_SUPABASE_ANON_KEY=<anon or publishable key>

Local: copy them into control_plane/admin_dashboard/.env
`);
  process.exit(1);
}

console.log("check-env: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY look set");
