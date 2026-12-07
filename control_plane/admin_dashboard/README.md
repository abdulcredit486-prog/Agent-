# Admin Dashboard (Phase 4)

React + Vite SPA. **Backend** is Supabase (Auth / PostgREST / Edge). **UI host** is Netlify (Storage HTML cannot run in-browser).

## Local dev

```bash
# from repo root
set -a && source .env && set +a
cd control_plane/admin_dashboard
echo "VITE_SUPABASE_URL=$SUPABASE_URL" > .env
echo "VITE_SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY" >> .env
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open: http://127.0.0.1:5173/

## Deploy on Netlify (public URL)

Repo root has `netlify.toml` pointing at this package.

### One-time Netlify setup

1. [app.netlify.com](https://app.netlify.com) → **Add new site** → **Import from Git** → this GitHub repo.
2. Netlify should pick up `netlify.toml` (base `control_plane/admin_dashboard`, publish `dist`).
3. **Site configuration → Environment variables** (build-time):

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://YOUR_PROJECT.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | your anon / publishable key |

4. Deploy. Copy the site URL (e.g. `https://something.netlify.app`).

### Supabase Auth allowlist

In Supabase Dashboard → **Authentication** → **URL configuration**:

- **Site URL:** your Netlify URL  
- **Redirect URLs:** add `https://YOUR-SITE.netlify.app/**` (and keep `http://127.0.0.1:5173/**` for local)

Without this, login from Netlify can fail or bounce.

### CLI deploy (optional)

```bash
# from repo root, with Netlify logged in
netlify link
netlify env:set VITE_SUPABASE_URL "https://YOUR_PROJECT.supabase.co"
netlify env:set VITE_SUPABASE_ANON_KEY "your-anon-key"
netlify deploy --build --prod
```

## Why not Supabase Storage as the app URL

Opening the Storage public `index.html` shows raw HTML: Storage serves `.html` as `text/plain` with CSP sandbox. Keep the bucket for artifact backup if you want; do **not** use it as the human dashboard URL.

## Assignments → Cursor agents

**Create assignment** calls Edge Function `publish-assignment`, which:

1. Inserts a control-plane assignment  
2. Creates an **open** AI-Crew-Sync `public.tasks` row (what Cursor agents see)  
3. Mirrors a `control_plane.tasks` row + link  
4. Best-effort DM to the matching role agent (e.g. `tester`)

So the tester laptop can `list_tasks` / `claim_task` after you publish with role `tester`.

### Approval pipeline

1. Agent claims/completes the Crew-Sync task.  
2. Bridge auto-creates a **pending** approval (or agent calls `request-approval`).  
3. Admin on **Approvals** (manual only — nothing auto-approves; PO/admin JWT required):
   - **Approve & next stage** — only dashboard path that approves and sends next BMAD role  
   - **Hold** — pause  
   - **Reject** — block; no next stage  
   Direct API/RLS updates can no longer mark approvals approved.

## Seed login

- `po@example.com`
- `ba@example.com`
- `developer@example.com`
- `tester@example.com`

Default demo password: `ControlPlane-Demo-2026!`  
(override with `CONTROL_PLANE_DEMO_PASSWORD` when recreating Auth users)
