# BMAD Control Plane — Supabase-Orchestrated Architecture

**Status:** SUPERSEDED  
**Created:** 2026-12-07  
**Superseded by:** [plan-supabase-only.md](./plan-supabase-only.md) (Supabase-only hosting — **no Netlify**)

This document described Supabase orchestration with a **Netlify** dashboard. That hosting choice is obsolete. Keep this file for history only; do not implement from it.

**Stack locks (obsolete — see plan-supabase-only.md)**
- Database + API + Auth + Realtime + Edge logic: **Supabase**
- Admin Dashboard: ~~Netlify~~ → **Supabase Storage SPA**
- Agent coordination: **AI-Crew-Sync MCP**
- BMAD roles/skills: **local via git**

**Out of scope:** Google Cloud Run, Netlify, custom FastAPI Control API.

---

## 1. Goal

One control plane where:

- Humans operate assignments, approvals, health, and audit from a Netlify dashboard
- Cursor agents (PO / BA / Developer / Tester) coordinate via AI-Crew-Sync
- **All durable state and HTTP orchestration live in Supabase** — no custom FastAPI/Cloud Run backend

---

## 2. Target architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         NETLIFY                                  │
│  Admin Dashboard (React SPA)                                     │
│  - Supabase Auth (login)                                         │
│  - @supabase/supabase-js (CRUD + Realtime)                       │
│  - anon key only; never service-role                             │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTPS
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                         SUPABASE                                 │
│                                                                  │
│  Auth ──────────────► JWT on every client request                │
│                                                                  │
│  PostgREST ─────────► Auto REST over tables                      │
│     /rest/v1/users|laptops|sessions|assignments|tasks|           │
│                   approvals|health|audit                         │
│                                                                  │
│  Realtime ──────────► Dashboard live updates on table changes    │
│                                                                  │
│  Edge Functions ────► Orchestration beyond CRUD:                 │
│     decide-approval, claim-task, record-audit,                   │
│     upsert-health, register-laptop                               │
│                                                                  │
│  PostgreSQL + RLS ──► System of record + security boundary       │
│     migrations in control_plane/supabase/                        │
│                                                                  │
│  (optional) pg_cron ► health sweep / stale session cleanup       │
└───────────────────────────────┬─────────────────────────────────┘
                                │
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
┌───────────────────────┐                 ┌─────────────────────────┐
│ Cursor laptops        │                 │ AI-Crew-Sync MCP        │
│ PO / BA / Dev / Tester│◄── MCP ────────►│ Local (default) or      │
│ BMAD skills via git   │                 │ small host later        │
└───────────────────────┘                 └─────────────────────────┘
```

---

## 3. Orchestration model (who does what)

| Concern | Owner | Mechanism |
|---|---|---|
| Schema, constraints, indexes | Supabase Postgres | SQL migrations |
| Read/write authorization | Supabase RLS | Policies + `auth.uid()` / `current_control_user_id()` |
| Simple CRUD (list/create/update) | PostgREST | Dashboard `supabase.from('…')` |
| Multi-step workflow | Edge Functions | Atomic approve + audit + task status |
| Live UI | Realtime | Subscribe to `assignments`, `tasks`, `approvals`, `health` |
| Human identity | Supabase Auth | Email/OAuth → link `users.auth_user_id` |
| Agent identity | AI-Crew-Sync tokens + `users.agent_handle` | MCP bus; mirror status into `health` / `sessions` |
| BMAD method content | Git + local skills | No remote BMAD MCP required |
| Secrets | Supabase + Netlify env | Service role only in Edge Functions |

---

## 4. Data plane (already drafted)

Tables in `control_plane/supabase/migrations/`:

| Table | Role in orchestration |
|---|---|
| `users` | Humans + agents; links Auth and agent handles |
| `laptops` | Registered machines |
| `sessions` | Active Cursor windows / heartbeats |
| `assignments` | Work handed to a role/person |
| `tasks` + `task_dependencies` | Workflow units agents claim/complete |
| `approvals` | Human gates before proceeding |
| `health` | Agent/service/laptop status snapshot |
| `audit` | Append-only trail of orchestration events |

Seed: four human roles + four agent handles (`po`, `ba`, `developer`, `tester`) in `control_plane/supabase/seed.sql`.

---

## 5. API surface (Supabase-native)

### 5.1 PostgREST (direct table access)

Used for straightforward reads/writes under RLS:

- `GET` / `POST` / `PATCH` on `assignments`, `tasks`, `approvals`, `laptops`, `health`, `audit`, `users`, `sessions`
- Filters, ordering, pagination via PostgREST query params
- Dashboard never uses the service-role key

### 5.2 Edge Functions (orchestration)

| Function | Trigger | Behavior |
|---|---|---|
| `register-laptop` | Dashboard / first login | Upsert `laptops`, open `sessions`, audit |
| `claim-task` | Agent adapter or dashboard | Set `tasks.status=claimed`, `claimed_by`, audit; reject if blocked by deps |
| `complete-task` | Agent adapter or dashboard | Set `done` + `completed_at`, audit; optionally open next approval |
| `request-approval` | Workflow step | Insert `approvals` pending; audit |
| `decide-approval` | Human in dashboard | Approve/reject atomically; update related task/assignment; audit |
| `upsert-health` | Heartbeat from laptop/MCP bridge | Upsert `health` by `(subject_type, subject_id)` |
| `team-snapshot` | Dashboard home | Aggregate open assignments, pending approvals, degraded health |

Edge Functions use the **service role** only inside the function runtime; clients call them with the user JWT.

### 5.3 Realtime channels

Dashboard subscribes to:

- `assignments` — board updates
- `tasks` — claim/complete live
- `approvals` — queue updates
- `health` — status strip

---

## 6. Auth & security

```
Human login (Netlify)
  → Supabase Auth session (JWT)
  → PostgREST / Edge Functions enforce RLS / verify JWT

Agent (Cursor)
  → AI-Crew-Sync MCP token (bus identity)
  → Optional bridge: Edge Function with agent token → maps handle → users.agent_handle
  → Never embed service-role in Cursor or Netlify
```

Rules:

- Netlify env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` only
- Edge Function secrets: `SUPABASE_SERVICE_ROLE_KEY`, DB URL if needed
- RLS remains the default deny for anon; authenticated policies already drafted
- `audit` is append-only (no update/delete policies for clients)

---

## 7. Component responsibilities

### Netlify Admin Dashboard

- Login / logout
- Assignments board
- Approvals queue (calls `decide-approval`)
- Tasks view
- Laptops / sessions
- Health strip + recent audit
- Realtime refresh

### Supabase

- All persistence
- Auth
- Auto REST (PostgREST)
- Edge orchestration
- Realtime fan-out

### AI-Crew-Sync MCP

- Agent messaging, claims, locks, notes across Cursor windows
- **Not replaced by Supabase** — different protocol
- Bridge pattern: when an agent completes MCP work, call Edge Function to mirror state into `tasks` / `audit` / `health`

### BMAD skills (local)

- Role prompts and workflows from the repo
- No BMAD Remote MCP in this architecture

---

## 8. End-to-end orchestration flows

### Flow A — Assign work

1. PO logs into dashboard (Supabase Auth)
2. Creates row in `assignments` via PostgREST
3. Optionally creates child `tasks`
4. Realtime pushes to other open dashboards
5. Audit insert (client or Edge Function)

### Flow B — Agent executes

1. Developer Cursor claims MCP task on AI-Crew-Sync
2. Bridge calls `claim-task` Edge Function → Supabase `tasks` updated
3. On finish, bridge calls `complete-task`
4. If gate required → `request-approval`
5. Dashboard shows pending approval live

### Flow C — Human approval

1. Approver opens Approvals queue
2. Calls `decide-approval`
3. Function: update approval + related task/assignment + audit in one transaction
4. Realtime updates agents/dashboard; workflow continues

### Flow D — Health

1. Laptop/agent heartbeat → `upsert-health`
2. Dashboard Realtime shows ok / degraded / down
3. Optional `pg_cron` marks stale sessions down

---

## 9. Revised phase plan (no GCP)

| Phase | Work | Deliverable |
|---|---|---|
| **0** | Docs + env + ADR for Supabase-only | Architecture + `.env.example` |
| **1** | Schema / RLS / seed | Migrations — apply to Supabase project |
| **2** | Supabase project live + PostgREST verified | Tables queryable; seed roles visible |
| **3** | Edge Functions for orchestration | `decide-approval`, `claim-task`, `complete-task`, `upsert-health` |
| **4** | Netlify Admin Dashboard | SPA against Supabase Auth + client + Realtime |
| **5** | AI-Crew-Sync ↔ Supabase bridge | MCP completions mirrored into control-plane tables |
| **6** | E2E dry run | Four roles + approval gate + audit trail |

**Removed:** Cloud Run Control API, GCP project, BMAD Remote MCP (deferred).

**Retire / stop expanding:** `control_plane/main.py` FastAPI stubs — replaced by PostgREST + Edge Functions.

---

## 10. Env map (Supabase + Netlify only)

| Variable | Where | Secret? |
|---|---|---|
| `SUPABASE_URL` | Netlify + Edge + local | No |
| `SUPABASE_ANON_KEY` | Netlify / browser | Public-scoped |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions only | Yes |
| `VITE_SUPABASE_URL` | Netlify build | No |
| `VITE_SUPABASE_ANON_KEY` | Netlify build | Public-scoped |
| `AI_CREW_SYNC_*` | Cursor MCP config | Token = yes |

No `CONTROL_API_PUBLIC_URL`, no Cloud Run URLs, no GCP secrets.

---

## 11. What we keep from current repo

- `control_plane/supabase/migrations/*` — apply as-is
- `control_plane/supabase/seed.sql`
- Initiative docs under `_bmad-output/initiative-bmad-control-plane/`
- Isolation from `todo.py` / `task_manager/`

## 12. What we change

- Architecture ADR → Supabase + Netlify (no GCP Control API)
- `plan.md` → phases above
- `.env.example` → drop Cloud Run / Control API vars; keep Supabase + Netlify + MCP
- FastAPI package → freeze or remove after Edge Functions exist
- Contract → document PostgREST resources + Edge Function HTTP shapes (not FastAPI OpenAPI as source of truth)

---

## 13. Success criteria

1. Dashboard on Netlify authenticates via Supabase and manages assignments/approvals with no custom backend server.
2. All durable control-plane state lives only in Supabase Postgres.
3. Edge Functions perform multi-step workflow safely under service role.
4. Four Cursor roles coordinate on AI-Crew-Sync; mirrored state appears in Supabase and the dashboard.
5. No Google Cloud dependency for the control plane.

---

## 14. Immediate next steps

1. Create Supabase project; apply migrations + seed (`control_plane/supabase/README.md`).
2. Update ADR + `plan.md` + `.env.example` to match this document (if not already).
3. Verify PostgREST: list `users` / `assignments` with anon or authenticated client.
4. Implement Edge Functions (Phase 3), then Netlify dashboard (Phase 4).
