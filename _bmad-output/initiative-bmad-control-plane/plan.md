# BMAD Control Plane — Implementation Plan (pointer)

**Canonical plan:** [plan-supabase-only.md](./plan-supabase-only.md)  
**E2E runbook:** [e2e-phase6-runbook.md](./e2e-phase6-runbook.md)

**Stack:** Supabase backend (Postgres, Auth, PostgREST, Realtime, Edge Functions). Admin UI on **Netlify** (or local Vite); Storage HTML is sandboxed and not used as the app URL. AI-Crew-Sync local. No GCP.

**Status:** Phase 6 complete — initiative dry run **PASS**.

| Phase | Name | Status |
|---|---|---|
| 0 | Foundations (docs + env) | DONE |
| 1 | Schema, RLS, seed | DONE |
| 2 | Live Supabase project + PostgREST | DONE |
| 3 | Edge Functions | DONE |
| 4 | Admin SPA (Vite + Storage artifacts) | DONE |
| 5 | AI-Crew-Sync bridge | DONE |
| 6 | E2E dry run | **DONE / PASS** |

**Dashboard UI:** http://127.0.0.1:5173/ (`cd control_plane/admin_dashboard && npm run dev`)
