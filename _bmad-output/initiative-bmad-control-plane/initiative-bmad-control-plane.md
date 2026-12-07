---
title: 'BMAD Control Plane'
type: initiative
created: '2026-12-07'
status: dry-run-pass
stack:
  hosting: Supabase-only
  dashboard: Supabase Storage SPA
  orchestration: PostgREST + Auth + Realtime + Edge Functions
  database: Supabase PostgreSQL
  coordination: AI-Crew-Sync MCP
---

# BMAD Control Plane

## Intent

**Problem:** Multi-role BMAD work (PO, BA, Developer, Tester) across Cursor laptops needs a shared control plane for assignments, approvals, agent coordination, health, and audit.

**Approach:** Host **everything** on **Supabase** (Postgres, Auth, PostgREST, Realtime, Edge Functions, Admin SPA via Storage). Coordinate agents with **AI-Crew-Sync MCP** locally. BMAD skills stay in git. Keep `todo.py` and `task_manager/` isolated. **No Netlify. No GCP Control API.**

**Success signal:** Humans operate the Storage-hosted SPA; agents coordinate on AI-Crew-Sync with mirrored state in Supabase; approvals and audit are durable.

## Goals

- Single Supabase project for data, API, auth, realtime, orchestration, and dashboard hosting
- Edge Functions for multi-step workflow
- AI-Crew-Sync for the agent bus; optional Supabase bridge

## Non-goals

- Netlify or other separate frontend hosts
- Google Cloud Run / custom FastAPI Control API
- Merging with `todo.py` / `task_manager/`
- BMAD Remote MCP (deferred)
- Committing secrets or live DB dumps

## Auth

| Actor | Mechanism |
|---|---|
| Humans (SPA) | Supabase Auth JWT + anon key |
| Edge Functions | Service role inside function only |
| Agents | AI-Crew-Sync tokens; bridge → `users.agent_handle` |

## Phases

Canonical: [plan-supabase-only.md](./plan-supabase-only.md).

**Current:** Phase 6 E2E dry run **PASS** — see [e2e-phase6-runbook.md](./e2e-phase6-runbook.md).

## Artifacts

| Artifact | Path |
|---|---|
| Canonical plan | `plan-supabase-only.md` |
| Topology | `deployment-topology.md` |
| ADR | `docs/decisions/adr-bmad-control-plane-topology.md` |
| Migrations | `control_plane/supabase/` |
| Env | `control_plane/.env.example` |
