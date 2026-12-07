# Supabase schema — Phase 1 + Phase 2

**Hosting:** Supabase-only.  
**Canonical plan:** `_bmad-output/initiative-bmad-control-plane/plan-supabase-only.md`  
**Live project:** `itqygswtsjuncikmykty` (Agent) — schema applied in Phase 2.

## Important: schema isolation

This Supabase project also hosts **AI-Crew-Sync** tables in `public` (including `public.tasks`).  
BMAD control-plane objects live in schema **`control_plane`** so they never collide.

| Access path | Use |
|---|---|
| SQL | `control_plane.users`, `control_plane.tasks`, … |
| PostgREST (default exposed schemas) | `public.cp_*` views → `/rest/v1/cp_users`, etc. |
| PostgREST + Exposed schemas | Prefer adding `control_plane` in Dashboard → Settings → Data API, then `Accept-Profile: control_plane` |

## Files (apply order)

| Order | File | Purpose |
|---|---|---|
| 1 | `migrations/20261207120000_init_control_plane.sql` | Schema `control_plane`, enums, tables, triggers |
| 2 | `migrations/20261207120100_rls_policies.sql` | RLS + `current_control_user_id()` |
| 3 | `migrations/20261207120200_grants_realtime_auth_fk.sql` | Grants, Realtime, `auth.users` FK |
| 4 | `migrations/20261207120300_public_api_views.sql` | `public.cp_*` views for PostgREST |
| 5 | `seed.sql` | Four human + four agent roles |

## Apply / push (CLI)

From repo root (project already linked under `control_plane/supabase/.temp`):

```bash
SUPABASE_YES=1 supabase db push --workdir control_plane --remote --yes
SUPABASE_YES=1 supabase db query --workdir control_plane --remote --yes -f supabase/seed.sql
```

> Note: root `.env` `DATABASE_URL` password may be a placeholder. Prefer CLI `--remote` (uses logged-in Supabase account) over `psql`.

## Verify

```sql
select display_name, kind::text, primary_role::text, agent_handle
from control_plane.users
order by kind::text, primary_role::text;
```

PostgREST (service role or authenticated JWT):

```http
GET /rest/v1/cp_users?select=display_name,kind,primary_role,agent_handle
```

Phase 2 smoke result: **8 users** (4 human + 4 agent roles).

## Tables (`control_plane.*`)

`users`, `laptops`, `sessions`, `assignments`, `tasks`, `task_dependencies`, `approvals`, `health`, `audit`

## Optional next hardening

1. Dashboard → Settings → Data API → add exposed schema `control_plane`.
2. Replace root `.env` with real `DATABASE_URL` / rotate keys if placeholders remain.
3. Link Auth users: `update control_plane.users set auth_user_id = '…' where email = '…';
