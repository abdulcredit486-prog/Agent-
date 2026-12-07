# Admin Dashboard (Phase 4)

React + Vite SPA hosted on **Supabase Storage** bucket `admin-dashboard`.

## Local dev

```bash
# from repo root
set -a && source .env && set +a
cd control_plane/admin_dashboard
echo "VITE_SUPABASE_URL=$SUPABASE_URL" > .env
echo "VITE_SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY" >> .env
npm install
npm run dev
```

## Why the Storage URL shows HTML source

Opening:

`https://…supabase.co/storage/v1/object/public/admin-dashboard/index.html`

shows raw HTML because Supabase Storage serves `.html` as `text/plain` with
`Content-Security-Policy: default-src 'none'; sandbox`. Browsers will not render or
run the SPA from that URL. Assets are still stored in the bucket for backup/deploy.

## Use the dashboard (recommended)

Run the SPA locally; it still talks to the live Supabase project:

```bash
cd control_plane/admin_dashboard
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open: http://127.0.0.1:5173/

Login: `po@example.com` / `ControlPlane-Demo-2026!`

## Seed login

Auth users were created/linked in Phase 4 for:

- `po@example.com`
- `ba@example.com`
- `developer@example.com`
- `tester@example.com`

Default demo password (override with env `CONTROL_PLANE_DEMO_PASSWORD` when recreating):

`ControlPlane-Demo-2026!`

Change this password in Supabase Auth for anything beyond local demos.
