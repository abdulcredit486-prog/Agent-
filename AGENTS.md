<!-- bmad:context -->
<!-- Verified 2026-12-04 against 7ecbb95. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

## developer-agent

Workspace holding two separate apps: `todo.py` (Python 3 stdlib CLI) and `task_manager/` (FastAPI, stdlib `sqlite3`, static HTML/CSS/JS web app). Planning artifacts live in `_bmad-output/`, architecture decision records in `docs/decisions/`.

## Policy

- Never commit secrets or `.env` files. Put an example in `.env.example` with placeholders only.
- Never commit `.venv/` or runtime `*.db` files; both stay local and gitignored.
- Never commit directly to `main`. Use a branch.
- Keep `todo.py` (Python 3 stdlib only) and `task_manager/` strictly isolated.
- Do not invent a `src/` layout or product features. Further product features wait for a story.

## Where things are

- `todo.py` — legacy CLI to-do script (`todos.json`)
- `task_manager/` — FastAPI app, SQLite repository (`repository.py`), static UI (`static/`)
- `tests/task_manager/` — Pytest backend/contract suite and zero-dependency Node UI tests (`js/`)
- `docs/decisions/` — ADRs for timestamp idempotency, strict PATCH payloads, and the Node UI test harness
- `_bmad-output/initiative-mini-task-manager/` — architecture spine, `contract.yaml`, stories, and retrospective

## Running and verifying

- CLI app: `python3 todo.py add <text> | list | complete <number>` (persists to `todos.json`).
- Web app: start from repo root with `.venv/bin/uvicorn task_manager.main:app --reload` (defaults to `mini_task_manager.db` in the working directory; override with `TASK_MANAGER_DB_PATH`).
- Python tests: `.venv/bin/python -m pytest tests/task_manager` (configured via `pytest.ini`, dependencies in `requirements.txt`).
- JS UI tests: `npm test` (runs `node --test tests/task_manager/js/*.test.mjs` via `package.json`; uses Node 22+ built-ins with no `node_modules`).

## Conventions that differ from defaults

- Keep all SQLite queries in `task_manager/repository.py` using `?` parameters; render user text in `task_manager/static/app.js` using DOM text APIs only (never `innerHTML`).
- `PATCH` schemas (`TaskUpdate`, `TaskCompleteRequest`) use `extra="forbid"` and return the stored row without rewriting `updated_at` when no field changes.

<!-- /bmad:context -->

## BMAD Control Plane (separate initiative)

- Backend: **Supabase** (Postgres + PostgREST + Auth + Realtime + Edge Functions) + **AI-Crew-Sync** MCP. No Google Cloud Control API.
- Admin SPA UI: **Netlify** (see root `netlify.toml` + `control_plane/admin_dashboard/README.md`); local Vite also OK. Storage HTML is not a usable app host.
- Package: `control_plane/supabase/` for SQL; FastAPI under `control_plane/main.py` is frozen/superseded. Do not mix with `task_manager/`.
- Architecture / plan: `_bmad-output/initiative-bmad-control-plane/plan-supabase-only.md`
- Env template: `control_plane/.env.example` (never commit `.env`)

### Approval rules for ALL agents (developer / tester / etc.)

- Saying a task is **completed** means: finish the Crew-Sync task and leave a **pending** approval for the human admin. It does **NOT** mean approve.
- **Never** call `decide-approval`. **Never** sign in as `po@example.com` / PO. **Never** mark `cp_approvals` as approved/rejected/held.
- Only the human on the Admin Dashboard clicks **Approve & next stage** / Hold / Reject.
- When the user says “completed”, use `complete_task` (and/or control-plane complete with `request_approval`) so status stays **pending** until the dashboard.

