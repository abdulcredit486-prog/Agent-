# BMAD Control Plane — Complete Plan (Supabase-Only Hosting)

**Created:** 2026-12-07  
**Status:** Canonical plan (replaces Netlify / GCP hosting choices)  
**Phase progress:** Phase 0–6 **DONE** (initiative dry run complete)  
**Live project:** `itqygswtsjuncikmykty` (schema + Edge Functions + Admin SPA + crew bridge)  
**Dashboard UI:** **Netlify** (or local Vite). Storage HTML URL is text/plain/sandboxed — not a usable app host. Backend remains Supabase.  
**E2E runbook:** [e2e-phase6-runbook.md](./e2e-phase6-runbook.md)  
**Rule:** Implement **phase by phase**. After each phase, stop and wait for approval.

---

## Stack locks

| Layer | Choice |
|---|---|
| Database | Supabase PostgreSQL |
| Auth | Supabase Auth |
| Auto REST API | Supabase PostgREST |
| Live updates | Supabase Realtime |
| Workflow orchestration | Supabase Edge Functions |
| Admin Dashboard hosting | **Netlify** (Vite SPA). Supabase Storage kept optional for artifacts only |
| Agent coordination | AI-Crew-Sync MCP (local on Cursor laptops) |
| BMAD roles / skills | Local via git (no BMAD Remote MCP) |

**Explicitly out**
- Netlify
- Google Cloud / Cloud Run
- Custom FastAPI Control API (frozen legacy under `control_plane/main.py`)
- Hosting AI-Crew-Sync inside Supabase (MCP is not HTTP REST)

---

## Target architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                     SUPABASE (entire host)                        │
│                                                                  │
│  Storage (public bucket)                                         │
│    └── Admin Dashboard SPA (HTML/JS/CSS)                         │
│         Auth via Supabase Auth                                   │
│         Data via PostgREST + Realtime + Edge Functions           │
│         anon key only in the browser                             │
│                                                                  │
│  Auth ──────────────► JWT for humans                             │
│  PostgREST ─────────► /rest/v1/{tables} under RLS                │
│  Realtime ──────────► live board / approvals / health            │
│  Edge Functions ────► claim-task, complete-task,                 │
│                       request-approval, decide-approval,         │
│                       upsert-health, register-laptop,            │
│                       team-snapshot, (optional) spa-router       │
│  PostgreSQL + RLS ──► system of record                           │
│  (optional) pg_cron ► stale session / health sweep               │
└───────────────────────────────┬──────────────────────────────────┘
                                │
                ┌───────────────┴───────────────┐
                ▼                               ▼
┌───────────────────────────┐     ┌─────────────────────────────┐
│ Cursor laptops            │     │ AI-Crew-Sync MCP            │
│ PO / BA / Developer /     │◄───►│ Local (default)             │
│ Tester                    │ MCP │ Optional bridge → Edge Fns  │
│ BMAD skills via git       │     │                             │
└───────────────────────────┘     └─────────────────────────────┘
```

---

## Why the SPA UI is on Netlify (backend still Supabase)

Supabase does **not** offer Netlify-style static hosting. Public Storage serves `.html` as `text/plain` with CSP sandbox, so browsers cannot run the admin SPA from a Storage URL. Edge HTML responses are similarly constrained.

**Decision (post Phase 6):** host the Vite build on **Netlify**; keep Auth/DB/API/Realtime/Edge on Supabase. Local Vite remains valid for development. Storage bucket `admin-dashboard` is optional artifact backup only.

---

## Orchestration model

| Concern | Owner | Mechanism |
|---|---|---|
| Schema / indexes | Postgres | SQL migrations in `control_plane/supabase/` |
| Authorization | RLS | Policies + `auth.uid()` / `current_control_user_id()` |
| Simple CRUD | PostgREST | `supabase.from('…')` from the SPA |
| Multi-step workflow | Edge Functions | Atomic claim / complete / decide-approval + audit |
| Live UI | Realtime | Subscribe to assignments, tasks, approvals, health |
| Human identity | Auth | Link `users.auth_user_id` after signup |
| Agent identity | AI-Crew-Sync | `users.agent_handle`; bridge mirrors into tables |
| Dashboard hosting | Storage | Static SPA; anon key only |
| Secrets | Project secrets | Service role **only** in Edge Functions |

---

## Data plane

| Table | Purpose |
|---|---|
| `users` | Humans + agents; Auth + agent handles |
| `laptops` | Registered machines |
| `sessions` | Cursor windows / heartbeats |
| `assignments` | Work handed to a role/person |
| `tasks` + `task_dependencies` | Workflow units agents claim/complete |
| `approvals` | Human gates |
| `health` | Agent / service / laptop status |
| `audit` | Append-only event trail |

**Artifacts already on disk**
- `control_plane/supabase/migrations/20261207120000_init_control_plane.sql`
- `control_plane/supabase/migrations/20261207120100_rls_policies.sql`
- `control_plane/supabase/seed.sql` (PO / BA / Developer / Tester humans + agents)

---

## API surface

### PostgREST (CRUD under RLS)

`users`, `laptops`, `sessions`, `assignments`, `tasks`, `task_dependencies`, `approvals`, `health`, `audit`

### Edge Functions (orchestration)

| Function | Behavior |
|---|---|
| `register-laptop` | Upsert laptop + open session + audit |
| `claim-task` | Claim if deps clear; set status + `claimed_by` + audit |
| `complete-task` | Mark done; optional follow-on approval; audit |
| `request-approval` | Insert pending approval + audit |
| `decide-approval` | Approve/reject atomically + update related rows + audit |
| `upsert-health` | Upsert by `(subject_type, subject_id)` |
| `team-snapshot` | Aggregate open work, pending approvals, degraded health |
| `spa-router` (optional) | Serve SPA `index.html` for client-side routes |

---

## Auth & security

```
Human (Admin SPA in Storage)
  → Supabase Auth JWT
  → PostgREST / Edge Functions (RLS / JWT verify)
  → anon key in browser only

Agent (Cursor)
  → AI-Crew-Sync MCP token
  → optional bridge Edge Function → maps handle → users.agent_handle
  → never embed service-role in SPA or Cursor config
```

- SPA env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (or equivalent build-time public vars)
- Edge secrets: `SUPABASE_SERVICE_ROLE_KEY` (and DB URL only if required)
- `audit` is append-only for clients

---

## End-to-end flows

### A — Assign work
1. PO opens Admin SPA (Netlify or local Vite) and signs in.
2. **Create assignment** calls Edge Function `publish-assignment`:
   - inserts `control_plane.assignments`
   - creates an **open** AI-Crew-Sync `public.tasks` row (Cursor agents can `list_tasks` / `claim_task`)
   - mirrors `control_plane.tasks` + `crew_task_links`
3. Realtime updates other open SPA sessions.
4. Audit recorded (`assignment.publish`).

### B — Agent executes
1. Developer Cursor claims work on AI-Crew-Sync.
2. Bridge calls `claim-task` → Supabase `tasks` updated.
3. On finish → `complete-task`; if gated → `request-approval`.
4. SPA shows pending approval live.

### C — Human approval + next stage
1. Agent completes Crew-Sync task → bridge (or `complete-task` with `request_approval`) creates **pending** approval.
2. Approver uses Approvals view: **Approve → next stage**, **Hold**, or **Reject**.
3. `decide-approval`:
   - **approved** → completes current assignment; publishes next BMAD role task (po→ba→developer→tester) via shared publish helper
   - **held** → pauses; no next stage until later approve
   - **rejected** → blocks task; no next stage
4. Realtime refreshes SPA; next-role agent `list_tasks` / `claim_task`.

### D — Health
1. Heartbeat → `upsert-health`.
2. SPA Realtime shows ok / degraded / down.
3. Optional `pg_cron` marks stale sessions.

---

## Phased implementation plan

### Phase 0 — Foundations (docs + env for Supabase-only) — DONE

**Goal:** Lock stack: everything hosted on Supabase; no Netlify/GCP.

**Deliverables**
- This plan (`plan-supabase-only.md`)
- Updated ADR / topology / initiative / `plan.md` pointer / `.env.example` / `AGENTS.md`
- FastAPI skeleton remains frozen
- Older Netlify architecture doc marked SUPERSEDED

**Exit criteria:** Docs and env map mention only Supabase + local MCP. **Met.**

---

### Phase 1 — Schema, RLS, seed — DONE

**Goal:** Durable data model ready to apply.

**Deliverables**
- `migrations/20261207120000_init_control_plane.sql` — enums, tables, indexes, triggers
- `migrations/20261207120100_rls_policies.sql` — RLS + `current_control_user_id()`
- `migrations/20261207120200_grants_realtime_auth_fk.sql` — PostgREST grants, Realtime, `auth.users` FK
- `seed.sql` — PO/BA/Developer/Tester humans + agents; Supabase-only health subjects
- `config.toml` — CLI workdir hints
- `README.md` — apply order, verify SQL, RLS summary

**Exit criteria:** SQL is complete and documented; not yet required to be applied live. **Met.**

---

### Phase 2 — Live Supabase project + PostgREST check — DONE

**Goal:** Project exists; tables reachable.

**Deliverables**
- Migrations applied to project **Agent** (`itqygswtsjuncikmykty`)
- Schema isolated as `control_plane` (avoids clash with AI-Crew-Sync `public.tasks`)
- `public.cp_*` views for PostgREST
- Seed applied: 8 users (4 human + 4 agent)

**Exit criteria:** Seeded PO/BA/Developer/Tester rows visible. **Met** — `GET /rest/v1/cp_users` returned 8 rows (HTTP 200).

---

### Phase 3 — Edge Functions — DONE

**Goal:** Multi-step orchestration without a custom API server.

**Deliverables**
- Deployed: `register-laptop`, `claim-task`, `complete-task`, `request-approval`, `decide-approval`, `upsert-health`, `team-snapshot`
- Source: `control_plane/supabase/functions/`
- Uses `public.cp_*` views (PostgREST) until `control_plane` schema is exposed in Dashboard
- `spa-router` deferred to Phase 4

**Exit criteria:** `claim-task` / `decide-approval` / `upsert-health` work via authenticated calls. **Met** (HTTP 200/201; unauthenticated → 401).

---

### Phase 4 — Admin Dashboard on Supabase Storage — DONE

**Goal:** Human ops UI hosted inside the same Supabase project (no Netlify).

**Deliverables**
- SPA source: `control_plane/admin_dashboard/`
- Uploaded to public bucket `admin-dashboard`
- Auth login for seed humans (`po@example.com`, …) linked to `control_plane.users`
- Realtime subscriptions on `control_plane` tables
- `spa-router` Edge Function returns/redirects to Storage `index.html`

**Exit criteria:** Open Storage public URL → login → manage assignments/approvals. **Met** (dashboard HTTP 200; Auth password login 200).

---

### Phase 5 — AI-Crew-Sync ↔ Supabase bridge — DONE

**Goal:** Agent MCP work mirrors into control-plane tables.

**Deliverables**
- Edge Function `crew-sync-bridge` (mirrors `public.tasks` → `control_plane.tasks` + `crew_task_links`)
- CLI `control_plane/bridge/crew_bridge.py` (`sync` / `heartbeat` / `watch`)
- Heartbeat via `upsert-health` + `register-laptop`
- Smoke: MCP `bridge-smoke-1` claimed → synced `claimed` → completed → synced `done`

**Exit criteria:** MCP complete → row updates visible in SPA. **Met** (`control_plane.tasks` status `done` for `bridge-smoke-1`).

---

### Phase 6 — E2E dry run — DONE

**Goal:** Prove the full loop.

**Checklist**
1. Four roles seeded — **PASS**; live MCP online developer+tester — **PARTIAL**
2. PO assigns via control-plane API/SPA path — **PASS**
3. Agent claims/completes via MCP → mirrored — **PASS** (`e2e-phase6-1`)
4. Approval gate until human decides — **PASS**
5. Audit trail complete — **PASS**
6. No Netlify / GCP dependency — **PASS**

**Exit criteria:** Runbook with pass/fail recorded. **Met** → [e2e-phase6-runbook.md](./e2e-phase6-runbook.md) (**PASS**).

---

## Environment map

| Variable | Where | Secret? |
|---|---|---|
| `SUPABASE_URL` | Local, Edge, SPA build | No |
| `SUPABASE_ANON_KEY` | SPA (browser) | Public-scoped |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions only | Yes |
| `DATABASE_URL` | Optional local/admin SQL | Yes |
| `VITE_SUPABASE_URL` | SPA build | No |
| `VITE_SUPABASE_ANON_KEY` | SPA build | Public-scoped |
| `AI_CREW_SYNC_URL` | Cursor MCP config | No |
| `AI_CREW_SYNC_AGENT_TOKEN` | Cursor MCP config | Yes |

No Netlify vars. No Cloud Run / Control API URLs.

---

## Repo layout (intended)

```
control_plane/
  supabase/
    migrations/          # Phase 1
    seed.sql
    functions/           # Phase 3 Edge Functions
  admin_dashboard/       # Phase 4 SPA source (build → Storage)
  .env.example
  main.py                # FROZEN legacy — do not extend

_bmad-output/initiative-bmad-control-plane/
  plan-supabase-only.md  # THIS FILE — canonical plan
  architecture-supabase-orchestration.md  # older Netlify-era doc (superseded by this plan)
```

---

## What we keep / change / drop

| Keep | Change | Drop |
|---|---|---|
| SQL migrations + RLS + seed | Host dashboard on Supabase Storage | Netlify |
| AI-Crew-Sync for agents | Env + ADR → Supabase-only | GCP / Cloud Run |
| Isolation from `todo.py` / `task_manager/` | Contract = PostgREST + Edge Functions | Expanding FastAPI |
| Local BMAD skills via git | Phase gate: stop after each phase | BMAD Remote MCP (deferred) |

---

## Success criteria (program level)

1. All hosting for control-plane HTTP, data, auth, realtime, orchestration, and admin UI is **Supabase**.
2. No Netlify and no Google Cloud dependency.
3. Humans run the control plane from the Storage-hosted SPA.
4. Agents coordinate on AI-Crew-Sync; state mirrors into Supabase.
5. Approvals and audit are durable and visible in the SPA.

---

## Gate

After completing a phase: **report and stop**.  
Do not start the next phase until the human says to continue.

**Suggested start:** Phase 0 (realign docs/env to this Supabase-only plan), then Phase 1 (schema).
