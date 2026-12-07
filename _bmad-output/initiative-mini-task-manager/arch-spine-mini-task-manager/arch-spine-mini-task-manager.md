---
title: "Mini Task Management Application — Architecture Spine"
template: arch-spine
version: 1.0.0
status: final
created: "2026-12-04"
updated: "2026-12-04"
---

# Mini Task Management Application — Architecture Spine

## Context and Inherited Invariants

- **Initiative ticket:** [initiative-mini-task-manager.md](../initiative-mini-task-manager.md)
- **Initiative PRD:** [prd-mini-task-manager.md](../prd-mini-task-manager/prd-mini-task-manager.md)
- **Requirement Analysis:** [requirements-mini-task-manager.md](../requirements-mini-task-manager/requirements-mini-task-manager.md)

**Binding targets & invariants inherited from PRD:**
- `OKR-1`: 100% pass rate across create, view, update, complete, delete, validation, and 404 scenarios in Pytest + browser check.
- `OKR-2`: Zero drift between displayed pending/completed counts and committed SQLite state across all mutations and reloads.
- `OKR-3`: Local API median response < 100 ms (Passable) / < 30 ms (Good); page interactive < 1 s (Passable) / < 300 ms (Good).
- `INV-1` (Non-empty title ≤ 200 chars, HTTP `422` on invalid input), `INV-2` (Durable SQLite commit before response), `INV-3` (Exact count conservation), `INV-4` (Parameterized SQL + safe DOM rendering), `INV-5` (Zero changes to `todo.py`, `todos.json`, or existing files in `_bmad-output/initiative-cli-todo/`).

**Shared nouns:** `Task`, `TaskSummary`.

**Brownfield repo conventions ratified:**
- Repo root currently holds `todo.py` (Python 3 stdlib CLI) and `.venv/` (Python 3.12.3, currently only `pip` installed).
- Policy (`AGENTS.md`): never commit `.venv/` or secrets; never commit directly to `main`; keep product code modular and isolated from `todo.py`.

## Coupling Radar

Swept from PRD `Saved for this epic` notes across `E01` and `E02`:
- **Shared persistence & schema:** Both `E01` and `E02` read/write the same SQLite `tasks` table and must share one database initialization and connection helper so test isolation (`TASK_MANAGER_DB_PATH`) works identically across all tests.
- **Shared count calculation:** Both `E01` (initial load + create) and `E02` (toggle completion + delete) must produce exact `TaskSummary` counts (`pending`, `completed`, `total`) from a single repository query so counts can never diverge.
- **Shared error & validation contract:** Both `E01` (`POST`) and `E02` (`PATCH`, `DELETE`) share consistent HTTP status codes (`200`, `201`, `204`, `404`, `422`) and FastAPI JSON error envelopes so the browser UI handles errors uniformly.

## Design Paradigm and Boundaries

**Paradigm:** Simple, layered single-process monolith (FastAPI REST API + Static HTML/CSS/JS Frontend + SQLite Repository Layer). No ORM overhead, no Node/npm build step, no background workers.

```mermaid
flowchart TB
    subgraph Client["Browser Client (Static Assets)"]
        HTML["index.html"]
        CSS["styles.css"]
        JS["app.js (Fetch API + Safe DOM Rendering)"]
    end

    subgraph Server["FastAPI Application (task_manager/)"]
        MAIN["main.py (App Factory, Lifespan, Static Mount)"]
        ROUTES["routes.py (REST Endpoints /api/tasks)"]
        SCHEMAS["schemas.py (Pydantic v2 Request/Response Models)"]
        REPO["repository.py (Task CRUD + Summary SQL)"]
        DB["database.py (SQLite Connection + Schema Init)"]
    end

    SQLITE[("SQLite DB (tasks table)")]

    JS -->|JSON over HTTP| ROUTES
    HTML --> MAIN
    CSS --> MAIN
    ROUTES --> SCHEMAS
    ROUTES --> REPO
    MAIN --> ROUTES
    MAIN --> DB
    REPO --> DB
    DB -->|Parameterized sqlite3| SQLITE
```

**Layer ownership:**
- `database.py`: Resolves DB path (`TASK_MANAGER_DB_PATH` env var, defaulting to `mini_task_manager.db`), opens connections with `sqlite3.Row`, and runs idempotent `CREATE TABLE IF NOT EXISTS tasks (...)` on startup.
- `repository.py`: Sole owner of SQL statements (CRUD + atomic summary count calculation). No SQL in route handlers.
- `schemas.py`: Pydantic v2 models enforcing `INV-1` (trimmed non-empty title 1..200 chars, optional description ≤ 1,000 chars) and consistent response shapes.
- `routes.py`: Thin HTTP layer translating repository results to HTTP `200`/`201`/`204`/`404`/`422`.
- `static/` (`index.html`, `styles.css`, `app.js`): Served directly by FastAPI on `/` and `/static/*`; communicates exclusively via `/api/tasks` JSON endpoints and renders all user strings with `textContent` (`INV-4`).

## Invariants and Decisions

### AD-1 — App Factory & Configurable SQLite Path
- **Binds:** `all` (`E01`, `E02`)
- **Prevents:** Pytest suites polluting the developer's local SQLite file or leaking state between tests.
- **Rule:** Expose `create_app(db_path: str | Path | None = None) -> FastAPI` (defaulting to `os.getenv("TASK_MANAGER_DB_PATH", "mini_task_manager.db")`) and initialize the schema in FastAPI's lifespan handler. Module-level `app = create_app()` serves `uvicorn task_manager.main:app --reload`.
- **Why:** Guarantees isolated temporary SQLite databases per Pytest fixture (`tmp_path`) while keeping local startup a one-liner. Clears `OKR-1` and `INV-2`.

### AD-2 — Direct `sqlite3` Standard Library Repository (No Heavy ORM)
- **Binds:** `all` (`E01`, `E02`)
- **Prevents:** Unnecessary migration machinery, session-detachment bugs, and extra dependencies for a single-table local app.
- **Rule:** Use Python's built-in `sqlite3` module with context-managed transactions (`with conn:`) and parameterized `?` placeholders exclusively inside `task_manager/repository.py`.
- **Why:** Simple, fast (< 5 ms local queries, easily clearing `OKR-3`), transparent, and enforces `INV-2` and `INV-4`.

### AD-3 — Server-Derived Single Source of Truth for Task Counts
- **Binds:** `all` (`E01`, `E02`)
- **Prevents:** Client-side counter drift after edits, toggles, deletes, or multi-tab refreshes (`INV-3`, `OKR-2`).
- **Rule:** `GET /api/tasks` always returns `{ "tasks": [...], "counts": { "pending": int, "completed": int, "total": int } }` computed directly from SQLite (`SUM(CASE WHEN completed = 0 THEN 1 ELSE 0 END)` and `SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END)`). After any UI mutation (`POST`, `PATCH`, `DELETE`), the client re-fetches `GET /api/tasks` (or consumes fresh counts) to guarantee UI parity with SQLite.
- **Why:** Eliminates manual client-side increment/decrement bugs and guarantees exact count conservation (`RULE-3`).

### AD-4 — Clean REST Contract with Pydantic v2 Validation
- **Binds:** `all` (`E01`, `E02`)
- **Prevents:** Inconsistent request/response shapes or unvalidated empty titles reaching SQLite (`INV-1`).
- **Rule:** Follow the canonical OpenAPI contract in [`contract.yaml`](./contract.yaml):
  - `GET /api/tasks` → `200 OK` (`TaskListResponse` containing `tasks` + `counts`)
  - `POST /api/tasks` → `201 Created` (`TaskResponse`)
  - `GET /api/tasks/{task_id}` → `200 OK` (`TaskResponse`) or `404`
  - `PATCH /api/tasks/{task_id}` → `200 OK` (`TaskResponse`) for updating `title`, `description`, and/or `completed`
  - `PATCH /api/tasks/{task_id}/complete` → `200 OK` (`TaskResponse`) explicit completion toggle / setter (accepts optional `{"completed": bool}`; defaults to `true`)
  - `DELETE /api/tasks/{task_id}` → `204 No Content` or `404`
- **Why:** Clean REST semantics; supports both general `PATCH` updates and an explicit completion endpoint; Pydantic v2 automatically returns `422` for whitespace-only/oversized titles.

### AD-5 — Vanilla HTML/CSS/JavaScript Served by FastAPI (No Frontend Build Step)
- **Binds:** `all` (`E01`, `E02`)
- **Prevents:** Node/npm toolchain friction, CORS issues, and XSS vulnerabilities (`INV-4`).
- **Rule:** Serve `index.html` at `GET /` and static assets (`styles.css`, `app.js`) at `/static/*` from the same FastAPI origin. All user-supplied values (`title`, `description`) must be inserted via `element.textContent` / `input.value`, never `innerHTML`.
- **Why:** Zero CORS configuration, instant load (< 300 ms, clearing `OKR-3`), directly satisfies sponsor's HTML/CSS/JS stack requirement.
- **Delete confirmation (OQ-2, 2026-12-04):** The UI must show a confirmation dialog (native `window.confirm`, naming the task) before sending `DELETE /api/tasks/{id}`; cancelling sends nothing. This is a client-only rule (`RULE-6`): the API contract and `AD-4` are unchanged.

### AD-6 — Isolated Package Layout Preserving `todo.py`
- **Binds:** `all` (`E01`, `E02`)
- **Prevents:** Naming collisions or accidental edits to `todo.py` or `initiative-cli-todo` (`INV-5`).
- **Rule:** Place all application code under `task_manager/` and all automated tests under `tests/task_manager/`. Keep `todo.py`, `todos.json`, and `_bmad-output/initiative-cli-todo/` untouched.
- **Why:** Clean separation of initiatives in the same repository while staying flat and Pythonic.

### AD-7 — Pytest + FastAPI `TestClient` Verification Harness
- **Binds:** `all` (`E01`, `E02`)
- **Prevents:** Untested regressions in CRUD behavior, validation, persistence across connections, or count conservation (`OKR-1`, `OKR-2`).
- **Rule:** Use `pytest` with `fastapi.testclient.TestClient` (backed by `httpx`) and a `tmp_path` SQLite database fixture per test function, verifying HTTP status codes, JSON contracts, persistence across fresh app instances, and exact pending/completed counts.
- **Why:** Fast (< 2 s full suite), deterministic, zero external runtime dependencies.

## Consistency Conventions

| Concern | Convention |
| --- | --- |
| Python naming | `snake_case` for modules, functions, variables, DB columns; `PascalCase` for Pydantic models |
| JSON field naming | `snake_case` (`id`, `title`, `description`, `completed`, `created_at`, `updated_at`, `completed_at`, `counts.pending`, `counts.completed`, `counts.total`) |
| Task IDs | SQLite `INTEGER PRIMARY KEY AUTOINCREMENT` (`int`, positive) |
| Timestamps | ISO-8601 UTC strings (`YYYY-MM-DDTHH:MM:SSZ`, generated in Python via `datetime.now(timezone.utc)`) |
| Ordering | `GET /api/tasks` returns tasks ordered by `id DESC` (newest first) |
| Error responses | FastAPI standard JSON `{"detail": "..."}` (`404` for missing task, `422` for validation errors) |
| Configuration | Environment variable `TASK_MANAGER_DB_PATH` (default: `mini_task_manager.db` in repo root, gitignored) |
| Frontend security | Strictly `textContent` / DOM APIs for user data; `type="button"` on non-submit buttons |

## Stack

| Name | Version / Spec | Purpose |
| --- | --- | --- |
| Python | 3.12.3 (installed in `.venv`) | Runtime |
| FastAPI | `>=0.115,<1.0` | Web framework, Pydantic v2 validation, static hosting |
| Uvicorn | `>=0.32,<1.0` | Local ASGI server (`uvicorn task_manager.main:app --reload`) |
| SQLite | Python stdlib `sqlite3` | Local relational persistence |
| HTML5 / CSS3 / ES2022 JS | Browser native (no build step) | Responsive single-page task UI |
| Pytest | `>=8.3,<9.0` | Automated test runner |
| HTTPX | `>=0.27,<1.0` | Required by FastAPI `TestClient` in Pytest |

*(Exact versions will be pinned in `requirements.txt` upon installation in `.venv` during Story 1.1.)*

## Structural Seed and Operations

### Proposed Directory Scaffold (Created During Implementation — Not Yet Written)

```text
developer-agent/
├── todo.py                          # UNCHANGED (legacy CLI initiative)
├── requirements.txt                 # FastAPI, uvicorn, pytest, httpx (added in E01)
├── task_manager/
│   ├── __init__.py
│   ├── main.py                      # create_app(), lifespan, static & root routes
│   ├── database.py                  # SQLite connection helper + schema creation
│   ├── schemas.py                   # Pydantic v2 models (TaskCreate, TaskUpdate, TaskResponse, TaskListResponse)
│   ├── repository.py                # Parameterized SQLite CRUD + counts query
│   ├── routes.py                    # /api/tasks REST endpoints
│   └── static/
│       ├── index.html               # Semantic HTML shell (summary counts, create form, task list)
│       ├── styles.css               # Clean responsive styling (pending vs completed states)
│       └── app.js                   # Fetch API client + safe DOM rendering
└── tests/
    └── task_manager/
        ├── conftest.py              # Isolated tmp_path SQLite DB + TestClient fixture
        ├── test_tasks_create_list.py # E01 tests (create, list, counts, persistence, validation)
        └── test_tasks_lifecycle.py   # E02 tests (update, complete/toggle, delete, 404, counts)
```

### Core SQLite Schema (`tasks` table)

```sql
CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0 AND length(title) <= 200),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_completed ON tasks (completed);
```

### Core Entity ERD

```mermaid
erDiagram
    TASK {
        int id PK
        string title
        string description
        bool completed
        string created_at
        string updated_at
        string completed_at
    }
```

### Local Operations Envelope
- **Run locally:** `.venv/bin/uvicorn task_manager.main:app --reload` → serves UI at `http://127.0.0.1:8000` and OpenAPI docs at `http://127.0.0.1:8000/docs`.
- **Run tests:** `.venv/bin/pytest tests/task_manager` (only when explicitly requested/approved during implementation).
- **Database hygiene:** Add `mini_task_manager.db` (or `*.db`) to `.gitignore` so runtime data is never committed.

## Contract Index

| Contract | Status | Owning Epic | Canonical Path |
| --- | --- | --- | --- |
| Task Manager REST API v1 | Final (reconciled) | E01 (extended by E02) | `_bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml` |

## Capability Map

| Epic | Capability | Code Location | Governing ADs |
| --- | --- | --- | --- |
| **E01** | Task creation, listing, live counts, SQLite schema, static web shell | `task_manager/{main,database,schemas,repository,routes}.py`, `task_manager/static/*`, `tests/task_manager/test_tasks_create_list.py` | AD-1, AD-2, AD-3, AD-4, AD-5, AD-6, AD-7 |
| **E02** | Task editing, completion toggle, deletion, live count sync | `task_manager/{schemas,repository,routes}.py`, `task_manager/static/{styles.css,app.js}`, `tests/task_manager/test_tasks_lifecycle.py` | AD-2, AD-3, AD-4, AD-5, AD-6, AD-7 |

## Explicitly Deferred Decisions

| Decision | Owner | Revisit Trigger |
| --- | --- | --- |
| Pagination (`limit`/`offset`) on `GET /api/tasks` | Future initiative | Task count exceeds 500 items per user |
| Database schema migrations (Alembic / version table) | Future initiative | Second entity or breaking column change introduced |
| Authentication / multi-user tenancy | Out of scope | Requirement changes from local solo app to multi-user service |

## Open Questions

None. **OQ-3 resolved 2026-12-04:** `task_manager/` (code) and `tests/task_manager/` (tests) approved by the Project Owner; `todo.py` stays completely separate.
