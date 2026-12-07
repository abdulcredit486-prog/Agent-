---
title: 'Create tasks and view all persisted tasks'
type: feature
ticket: 1
created: '2026-12-04'
status: done
baseline_revision: 'cf3409fb0b1b97d96a78c3a142f820dec7de4cb2'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick, blind-hunter, edge-case-hunter, verification-gap, intent-alignment]
review_loop_iteration: 0
context:
  - /home/abdulmasood/Developement-Agent/developer-agent/AGENTS.md
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/tickets/epic-task-creation-and-listing/tickets/story-create-and-view-tasks.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** There is no web task manager. A user cannot create tasks or see saved ones in a browser, and nothing is stored in SQLite.

**Approach:** Build the first vertical slice of the Mini Task Management Application: a FastAPI app (`create_app`, SQLite via stdlib `sqlite3`) serving `POST /api/tasks`, `GET /api/tasks` and a static HTML/CSS/JS page with a create form, task list and empty state, plus an isolated Pytest suite. Success signal: tasks created in the browser survive a reload and a server restart, and Pytest passes.

## Boundaries & Constraints

**Always:** Follow `AD-1`..`AD-7` and `contract.yaml`. Title is trimmed, 1..200 chars; description optional, max 1000 chars; bad input returns `422` and leaves data untouched. Every acknowledged write is committed before responding. All SQL is parameterized and only in `task_manager/repository.py`. All user text is rendered with `textContent`, never `innerHTML`. Code lives in `task_manager/`, tests in `tests/task_manager/`. Newest tasks first (`id DESC`). Timestamps are UTC ISO-8601 `YYYY-MM-DDTHH:MM:SSZ`.

**Never:** Modify `todo.py`, `todos.json`, `AGENTS.md`, `README.md` or `_bmad-output/initiative-cli-todo/`. Overwrite `.gitignore` (append only). Implement the summary count bar UI or its dedicated count tests (story 1.2), `GET/PATCH/DELETE /api/tasks/{id}`, `PATCH .../complete`, edit/complete/delete controls (stories 2.1-2.3), pagination, auth or any frontend build tool. Commit, push, or create a git branch.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Create valid task | `POST {"title":"Buy groceries","description":"Milk and bread"}` | `201`, task with int `id`, `completed:false`, `created_at`/`updated_at` set, `completed_at:null`; row committed | No error expected |
| Description omitted | `POST {"title":"Call mum"}` | `201`, `description:""` | No error expected |
| Title padded | `POST {"title":"  Pay rent  "}` | `201`, `title:"Pay rent"` | No error expected |
| Blank or missing title | `""`, `"   "`, or no `title` | `422`; task count unchanged | FastAPI JSON error |
| Oversized title | 201 characters | `422`; task count unchanged | FastAPI JSON error |
| Boundary title | exactly 200 characters | `201` | No error expected |
| Oversized description | 1001 characters | `422`; task count unchanged | FastAPI JSON error |
| List empty | no tasks | `200`, `tasks:[]`, `counts` with zeros | No error expected |
| List order | tasks A then B created | `200`, B before A (`id DESC`) | No error expected |
| Restart persistence | new app instance, same DB file | same tasks, same fields, same order | No error expected |
| Hostile text | title `Review <script>alert(1)</script>` or `'); DROP TABLE tasks;--` | stored and returned verbatim; table intact | UI shows it as text |
| Config | `TASK_MANAGER_DB_PATH` set, `create_app()` called with no path | that file is used | No error expected |

</frozen-after-approval>

## Code Map

- `todo.py`, `AGENTS.md`, `README.md` -- unrelated legacy CLI and docs; read-only, never edit.
- `.gitignore` -- holds `.befall/`, `.venv/`, `todos.json`; append `*.db`, `__pycache__/`, `.pytest_cache/` only.
- `.venv/` -- Python 3.12.3 with only `pip`; install dependencies here.
- No existing `task_manager/`, `tests/`, `requirements.txt` or `pytest.ini`; everything below is new.
- Contract: `_bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml` -- `GET`/`POST /api/tasks`, schemas `TaskCreate`, `TaskResponse`, `TaskCounts`, `TaskListResponse`.

## Tasks & Acceptance

**Execution:**
- [x] `requirements.txt` -- `fastapi>=0.115,<1.0`, `uvicorn[standard]>=0.32,<1.0`, `pytest>=8.3,<9.0`, `httpx>=0.27,<1.0`; then install into `.venv` with `.venv/bin/python -m pip install -r requirements.txt` -- AD stack
- [x] `.gitignore` -- append `*.db`, `__pycache__/`, `.pytest_cache/` (keep existing lines) -- keep runtime data out of git
- [x] `pytest.ini` -- `[pytest]` with `testpaths = tests`, `pythonpath = .` -- lets bare `pytest` import `task_manager`
- [x] `task_manager/__init__.py` -- empty package marker -- AD-6
- [x] `task_manager/database.py` -- `resolve_db_path`, per-call `connect` (`sqlite3.Row`), `init_db` with the schema in the architecture doc (CHECK constraints plus `idx_tasks_completed`) -- AD-1, AD-2
- [x] `task_manager/schemas.py` -- Pydantic v2 `TaskCreate` (trim, 1..200; description max 1000, default ""), `TaskResponse`, `TaskCounts`, `TaskListResponse` -- AD-4, INV-1
- [x] `task_manager/repository.py` -- `TaskRepository(db_path)`: `create`, and `list_with_counts` reading tasks and counts in one read transaction; each call opens its own connection, uses `?` params, commits before returning -- AD-2, AD-3, INV-2, INV-4
- [x] `task_manager/routes.py` -- `APIRouter(prefix="/api/tasks")`: `GET ""` -> `TaskListResponse`, `POST ""` -> `201 TaskResponse`; sync handlers -- AD-4
- [x] `task_manager/main.py` -- `create_app(db_path=None)` with lifespan calling `init_db`, repository on `app.state`, router, `/static` mount, `GET /` serving `index.html`; module-level `app = create_app()` -- AD-1, AD-5
- [x] `task_manager/static/index.html` -- semantic page: heading, create form (title, description, submit), error area (`role="alert"`), task list, empty-state message -- AD-5
- [x] `task_manager/static/styles.css` -- clean responsive styling incl. a `.completed` class for later stories -- AD-5
- [x] `task_manager/static/app.js` -- fetch list on load; submit creates a task, shows a clear message on blank or `422`, resets the form, re-fetches the list; render only via `textContent`/`createElement`; no `innerHTML` -- AD-3, AD-5, INV-4
- [x] `tests/task_manager/conftest.py` -- `db_path` (`tmp_path`) and `client` (`with TestClient(create_app(db_path))`) fixtures -- AD-7
- [x] `tests/task_manager/test_tasks_create_list.py` -- one or more tests per I/O-matrix row, direct `sqlite3` check that a created row is committed, `GET /` and `/static/app.js` served, `app.js` free of `innerHTML`, list response has `counts` keys matching the contract -- AD-7

**Acceptance Criteria:**
- Given an initialized app, when `POST /api/tasks` gets a valid title and description, then `201` returns the full task with `completed:false` and it is committed to SQLite.
- Given `N` stored tasks, when `POST` gets a blank, whitespace-only or 201-char title, then `422` is returned and exactly `N` tasks remain.
- Given tasks A then B were created, when a fresh app instance on the same DB handles `GET /api/tasks`, then `200` lists B then A with unchanged fields.
- Given an empty database, when a user opens `/`, then an empty-state message shows; when they submit a task titled `Review <script>alert(1)</script>`, then it appears in the list as inert text, the form resets, and a reload still shows it.
- Given the isolated fixtures, when `pytest tests/task_manager` runs, then creation, default description, trimming, `422` cases, empty list, ordering and restart persistence all pass.

## Implementation Notes

## Plan Change Log

## Review Triage Log

Lenses: quick, blind-hunter, edge-case-hunter, verification-gap, intent-alignment. One review pass; patches applied directly; 23 tests pass afterwards.

**Patched**
- JS length checks counted UTF-16 units, not code points; emoji titles over 100 chars were wrongly blocked. Now `Array.from(text).length`.
- UI 422 handler always focused the title and mis-blamed it for unknown errors. Now `classifyValidationError` picks the message and the field, with a generic fallback and a null-safe `detail[0]`.
- NUL characters and lone surrogates passed Pydantic and produced a 500 (SQLite CHECK / encoding). Now rejected with 422 via `_reject_unstorable_text`; a `RequestValidationError` handler omits the echoed `input` (it could not be encoded).
- `resolve_db_path`: blank explicit path is ignored; env value is stripped before use.
- Dead `:memory:` branch removed from `init_db` (never worked with per-call connections).
- Duplicate `app.state` assignment in the lifespan removed.
- `.gitignore`: added `*.db-journal`, `*.db-wal`, `*.db-shm`.
- Tests added: `counts` after creates, NUL (title and description), lone surrogate, explicit path beats env var, blank env var falls back to the default.

**Deferred** (see `deferred-work.md`)
- Stale-response race between overlapping `loadTasks` calls.
- No `timeout` / `database is locked` handling and no `sqlite3.Error` handler (500s only under heavy concurrent writes).
- Create succeeds but the follow-up list reload fails: the form is already reset and the message does not say the task was saved.
- Browser-level verification of AC4 (empty state, inert `<script>` title, form reset, reload). The only UI tests check static files. No browser or JS harness exists.
- `AGENTS.md` is stale (says no `pyproject`/test setup, stdlib only). It was off-limits for this story.
- Default DB path is relative to the working directory.
- App served with `--lifespan off`, or a `TestClient` without `with`, skips `init_db`.

**Rejected**
- UI does not show `counts`: Story 1.2 scope.
- Whitespace-only description stored; unknown extra fields ignored: not required by the contract.
- DDL in `database.py` rather than `repository.py`: matches the plan's Code Map.
- Missing README, `maxlength` attributes, loading indicator, `created_at` second resolution: out of scope, ordering is by `id`.

## Design Notes

- Each repository call opens and closes its own `sqlite3` connection. FastAPI runs sync handlers in a thread pool and `sqlite3` connections are thread-bound, so a shared connection or a yield-dependency would be unsafe.
- `create_app` must not touch the database until lifespan runs; tests use `with TestClient(app)` so the schema exists. Importing `task_manager.main` must not create a `.db` file.
- `GET /api/tasks` already returns `counts` because the contract's `TaskListResponse` requires it; computing it is part of this slice, but its dedicated UI bar and count-focused tests belong to story 1.2.
- A 422 from FastAPI has a list in `detail`; `app.js` should not print raw JSON, it shows a plain message such as "Title is required (1-200 characters)".

## Verification

**Commands:**
- `.venv/bin/python -m pip install -r requirements.txt` -- expected: installs without error
- `.venv/bin/python -m pytest tests/task_manager -q` -- expected: all tests pass, zero failures or skips
- `.venv/bin/python -c "import task_manager.main"` -- expected: no output and no `*.db` file created
- `git diff --stat -- todo.py AGENTS.md README.md _bmad-output/initiative-cli-todo` -- expected: empty

**Manual checks (if no CLI):**
- Run `TASK_MANAGER_DB_PATH=/tmp/mtm-manual.db .venv/bin/uvicorn task_manager.main:app`, open `/`: empty state shows; create the `<script>` task, it renders as text with no alert; reload keeps it; browser console has no errors. Stop the server afterwards.

## Final Validation (2026-12-04)

Result: **approved, no blockers.** Not committed; waiting for the user's commit decision.

| AC | Result | Evidence |
|----|--------|----------|
| 1. Valid create returns 201 and is committed | Pass | `test_create_valid_task_and_committed_in_sqlite`, `test_create_task_trims_padded_title`, `test_create_task_omitted_description_defaults_to_empty` |
| 2. Blank or oversized title returns 422, count unchanged | Pass | `test_create_task_rejects_blank_or_missing_title` (5 cases), `test_create_task_rejects_oversized_title`, 200-char boundary, NUL and surrogate cases |
| 3. Newest-first, durable across a fresh app instance | Pass | `test_list_orders_newest_first`, `test_tasks_persist_across_app_restart` |
| 4. UI: empty state, inert `<script>` title, form reset, reload | Pass | Manual browser check by the user; no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`eval` in `static/` |
| 5. Pytest suite passes | Pass | 23 passed, 1 warning (Starlette `httpx` deprecation) |

Security: SQL uses `?` placeholders only, with no string-built SQL (`execute` call sites reviewed in `repository.py`, `database.py`). The hostile-title test shows the table survives `'); DROP TABLE tasks;--`. XSS: `textContent`/`createElement` only; the user confirmed no script execution. NUL and lone-surrogate input now returns 422.

Scope: `todo.py`, `AGENTS.md` and the tracked cli-todo plan are unchanged versus `HEAD`. The only tracked file modified is `.gitignore` (6 lines added).
