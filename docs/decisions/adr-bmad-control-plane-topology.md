# ADR-004: BMAD Control Plane hosting topology (Supabase-only)

## Context

The BMAD control plane needs a human Admin Dashboard, durable shared state, agent coordination across Cursor windows, and secure auth. Earlier drafts used Google Cloud for APIs/MCP and Netlify for the SPA. The team chose **complete hosting on Supabase** — no Netlify, no GCP Control API.

## Decision

1. **Database + Auth + Auto REST + Realtime + Edge orchestration:** Supabase only. Schema/RLS in `control_plane/supabase/`.
2. **Admin Dashboard hosting:** Static SPA uploaded to a **Supabase Storage** public bucket (optional Edge `spa-router` / custom domain). No Netlify.
3. **Agent coordination:** AI-Crew-Sync MCP stays local on Cursor laptops; optional Edge Function bridge mirrors outcomes into tables.
4. **BMAD roles/skills:** Local via git. BMAD Remote MCP deferred.
5. **Isolation:** Do not modify `todo.py` or `task_manager/`.
6. **Legacy FastAPI** under `control_plane/main.py` remains frozen / superseded by PostgREST + Edge Functions.

Canonical plan: `_bmad-output/initiative-bmad-control-plane/plan-supabase-only.md`.

## Options considered

- **Netlify for the SPA:** Rejected — user requires all hosting on Supabase.
- **Google Cloud Run Control API:** Rejected — PostgREST + Edge Functions cover the need.
- **No admin UI (Studio only):** Rejected — ops need a purpose-built assignments/approvals UI.
- **BMAD Remote MCP now:** Deferred — shared git skills are enough.

## Consequences

- Browser holds only the anon key; service role stays in Edge Function secrets.
- Dashboard production URL is the Storage public URL (or project custom domain), not a Netlify site.
- AI-Crew-Sync is still required for the MCP bus; Supabase does not replace it.
- Implement phase-by-phase per `plan-supabase-only.md`; stop after each phase for human approval.
