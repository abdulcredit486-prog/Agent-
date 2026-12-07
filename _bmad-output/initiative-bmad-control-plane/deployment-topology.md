# Deployment topology (Supabase-only)

Canonical plan: [plan-supabase-only.md](./plan-supabase-only.md).

**Admin SPA UI: Netlify. Backend: Supabase. No Google Cloud Control API.**

## Services

| Component | Where | Notes |
|---|---|---|
| Admin Dashboard SPA | Netlify | Vite build; env `VITE_SUPABASE_*`; see `netlify.toml` |
| Auto REST | Supabase PostgREST | Tables under RLS |
| Orchestration | Supabase Edge Functions | Multi-step workflow; service role in function only |
| Auth / Realtime | Supabase | Login + live subscriptions |
| PostgreSQL | Supabase | `control_plane/supabase/` migrations |
| AI-Crew-Sync MCP | Local Cursor | Optional bridge → Edge Functions |
| BMAD skills | Git / `.agents/skills` | No remote BMAD MCP |

## Network flow

```
Browser (SPA from Supabase Storage)
  │  HTTPS + Auth JWT + anon key
  ├─► PostgREST
  ├─► Edge Functions
  └─► Realtime

Cursor (PO / BA / Dev / Tester)
  │  MCP
  └─► AI-Crew-Sync (local)
         │  optional bridge
         └─► Edge Functions → Postgres tables
```

## Provisioning checklist (manual)

- [ ] Supabase project created
- [ ] Migrations + seed applied
- [ ] Auth providers configured
- [ ] Edge Function secrets set (Phase 3+)
- [ ] Public Storage bucket for admin SPA (Phase 4+)
- [ ] Cursor MCP → AI-Crew-Sync (Phase 5 bridge optional)

## Environment variable map

| Variable | Used by | Secret? |
|---|---|---|
| `SUPABASE_URL` | Local, Edge, SPA build | No |
| `SUPABASE_ANON_KEY` | SPA / browser | Public-scoped |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions only | Yes |
| `DATABASE_URL` | Optional local/admin SQL | Yes |
| `VITE_SUPABASE_URL` | SPA build | No |
| `VITE_SUPABASE_ANON_KEY` | SPA build | Public-scoped |
| `AI_CREW_SYNC_URL` | Cursor MCP | No |
| `AI_CREW_SYNC_AGENT_TOKEN` | Cursor MCP | Yes |

See `control_plane/.env.example`.
