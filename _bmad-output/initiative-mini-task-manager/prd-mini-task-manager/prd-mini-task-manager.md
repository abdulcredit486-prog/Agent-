---
title: "Mini Task Management Application — Initiative PRD"
template: prd
version: 1.4.0
status: final
created: "2026-12-04"
updated: "2026-12-04"
---

# Mini Task Management Application — Initiative PRD

## Problem and Users

**Audience & inputs:** Built for the Project Owner and BMAD delivery agents (`bmad-agent-architect`, `bmad-agent-po`, `bmad-build`). Builds directly on [Requirement Analysis](../requirements-mini-task-manager/requirements-mini-task-manager.md).

**Problem:** The workspace currently only provides a bare command-line to-do script (`todo.py`) that cannot edit or delete tasks, offers no web UI, and does not summarize pending versus completed workload. For daily task tracking—and for exercising the complete BMAD v7 delivery lifecycle on a realistic full-stack app—a self-contained web-based task manager with durable storage and automated tests is needed.

**Primary user:** A solo local user managing personal or project tasks through a desktop/laptop browser on `localhost`.

**Non-users:** Multi-tenant teams requiring authentication, permissions, notifications, or cloud synchronization.

## OKRs

**Objective 1:** Deliver a reliable, responsive local task management web application covering the complete task lifecycle with live workload counts.

| ID | Measure | Baseline | Passable (Ship Floor) | Good (Delivery Target) | Excellent (Stretch) | Measurement & Timing | Owning Epics |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **OKR-1** | Core task lifecycle pass rate (create, view, update, complete, delete + error/validation paths) | 0% (not built) | 100% of happy-path + invalid-input/404 API & persistence scenarios pass | 100% pass in Pytest + zero console errors in browser manual walkthrough | Full CRUD + edge cases verified across empty, large (500+ task), and restart scenarios | Automated Pytest suite run + manual browser check at epic close | E01, E02 |
| **OKR-2** | Pending/completed count accuracy across every state mutation | N/A | Zero drift between UI-displayed counts and SQLite row counts after any single action or reload | Zero drift across rapid consecutive create/edit/toggle/delete sequences without full page reload | Sub-100ms UI count reflection with optimistic or immediate server-confirmed refresh | Pytest count-conservation assertions + browser check after every mutation | E01, E02 |
| **OKR-3** | Local API & UI responsiveness under normal personal workload (up to 500 tasks) | N/A | Median local API response < 100 ms; page interactive < 1 s | Median local API response < 30 ms; page interactive < 300 ms | p95 API response < 25 ms with indexed SQLite queries | Local timing check during Pytest / browser verification at epic close | E01, E02 |

**Counter-metrics:**
- **Zero regression on legacy CLI** (keeps OKR-1 honest): `todo.py`, `todos.json`, and existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`) remain completely unmodified (acknowledging `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` added in `a381436`).
- **Zero broken-state persistence** (keeps OKR-2 honest): failed validation requests (e.g., blank title, unknown task ID) never corrupt existing SQLite rows or desync counts.

## Scope and Non-Goals

### In Now (MVP Initiative)
- Create a task with required title and optional description.
- View all tasks in a clean, responsive web UI backed by FastAPI + SQLite.
- Display live pending and completed task counts (and total) visibly in the UI.
- Update an existing task's title and description.
- Mark a task as completed (and toggle back to pending).
- Delete a task permanently, after the user confirms in a confirmation dialog.
- Automated Pytest test suite covering API contracts, validation rules, SQLite persistence, and count accuracy.

### Later (Explicitly Deferred)
- Filtering/searching tasks by status or keyword (bring in once user manages >30 active tasks).
- Due dates, priority tags, and sorting controls (bring in on a follow-up initiative).
- Packaging as a standalone installable Python CLI/service or Docker container.

### Never (Non-Goals for This Initiative)
- User login, authentication, or multi-user sharing.
- External hosted databases or frontend build pipelines (Webpack/Vite/React/TypeScript).
- Modifying `todo.py`, `todos.json`, or `_bmad-output/initiative-cli-todo/`.

## Invariants

- **INV-1 — Validated non-empty title (`RULE-1`):** No task may be persisted with an empty or whitespace-only title or a title exceeding 200 characters; invalid writes fail cleanly with HTTP `422` and leave stored data untouched.
- **INV-2 — Durable SQLite persistence:** Every acknowledged create, update, completion change, or delete is committed to SQLite before returning a success response and survives server restarts.
- **INV-3 — Count conservation (`RULE-3`):** Pending count and completed count returned by the API and rendered in the UI always reflect the exact committed SQLite state (`pending + completed == total`).
- **INV-4 — Safe HTML rendering & parameterized SQL:** All database operations use parameterized SQLite queries (zero string interpolation), and all user-entered task text is rendered safely in the browser via DOM text APIs (zero `innerHTML` injection).
- **INV-5 — Legacy isolation (`RULE-5`):** No existing file in `todo.py`, `todos.json`, or `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`) is modified or deleted by this initiative (acknowledging `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` added in `a381436`).

## Shared Nouns and Seams

| Noun | Definition | Major States | System of Record |
| --- | --- | --- | --- |
| **Task** | A single user work item with `id`, `title`, optional `description`, `completed` boolean, `created_at`, `updated_at`, and optional `completed_at`. | `pending` (`completed=false`) ↔ `completed` (`completed=true`) → deleted | SQLite `tasks` table (owned by FastAPI backend) |
| **TaskSummary** | Aggregate counts computed from the `tasks` table: `pending`, `completed`, and `total`. | Derived live on every read/mutation | Computed from SQLite `tasks` table |

```mermaid
stateDiagram-v2
    [*] --> pending: Create task (E01)
    pending --> pending: Update title/description (E02)
    pending --> completed: Mark completed (E02)
    completed --> pending: Mark pending / toggle (E02)
    completed --> completed: Update title/description (E02)
    pending --> [*]: Delete task (E02)
    completed --> [*]: Delete task (E02)
```

### External Seams

```mermaid
flowchart LR
    Browser["Browser UI (HTML / CSS / JS)"] <-->|JSON over HTTP /api/tasks| API["FastAPI App (Python 3.12)"]
    Browser -->|GET / and /static/*| API
    API <-->|Parameterized sqlite3| DB["SQLite Database File"]
    Pytest["Pytest Test Suite (TestClient)"] -->|Isolated temp SQLite DB| API
```

## Journeys

### UJ-1 — Capture tasks and check progress (`E01`)
1. The user opens `http://127.0.0.1:8000` in a browser (`E01`).
2. The app loads all persisted tasks and displays live pending and completed task counts (`E01`).
3. The user enters a task title (and optional description) and submits; the new pending task appears immediately and the pending count increments by 1 (`E01`).
4. The user reloads the browser and sees the exact same tasks and counts (`E01`).

### UJ-2 — Refine and complete a task (`E02`)
1. From the task list, the user edits a task's title or description and saves; the updated text persists in SQLite and displays immediately (`E02`).
2. The user marks the task as completed; the task visually switches to completed state, the pending count decrements by 1, and the completed count increments by 1 (`E02`).
3. If clicked again, the task toggles back to pending and the counts revert accurately (`E02`).

### UJ-3 — Remove an unneeded task (`E02`)
1. From the task list, the user clicks delete on any pending or completed task (`E02`).
2. A confirmation dialog names the task and asks the user to confirm permanent deletion (`E02`).
3. If the user cancels or dismisses the dialog, nothing changes (`E02`).
4. If the user confirms, the task is removed from SQLite and the UI list immediately, and the corresponding pending or completed counter decrements by 1 (`E02`).

## Epic Map

### E01 — Task Creation, Listing & Live Counts (`epic-task-creation-and-listing`)
Delivers the core web application shell, SQLite persistence layer, task creation, full task listing, and live pending/completed count display for a solo local user.
- **Outcome:** A user can start the app, create tasks, view all saved tasks across restarts, and see accurate live pending/completed counts.
- **Moves OKRs:** OKR-1, OKR-2, OKR-3.
- **Dependencies:** None (first epic; establishes the FastAPI app, SQLite schema, static frontend shell, and Pytest harness).
- **Saved for this epic:**
  - Title is required (trimmed non-empty, max 200 chars); description is optional (max 1,000 chars).
  - Show a helpful empty state when no tasks exist yet (`0 pending, 0 completed`).
  - Keep newest tasks easy to find (ordered newest-first by default, or deterministic `id DESC`).

### E02 — Task Editing, Completion & Deletion (`epic-task-lifecycle-management`)
Delivers full lifecycle management for existing tasks: editing title/description, marking tasks completed (and toggling back to pending), and permanently deleting tasks, with real-time count synchronization.
- **Outcome:** A user can update, complete/uncomplete, and delete any task in the UI or API, with changes persisted in SQLite and pending/completed counts always exact.
- **Moves OKRs:** OKR-1, OKR-2, OKR-3.
- **Dependencies:** Depends on `E01` (SQLite `tasks` schema, FastAPI app shell, `GET/POST /api/tasks`, and base UI task list + count summary bar).
- **Saved for this epic:**
  - Inline edit mode in the task list with Save and Cancel controls plus validation feedback.
  - Clear visual distinction for completed tasks (checkbox/button state + strikethrough styling).
  - Clean `404 Not Found` API handling and UI error banner when acting on a missing task.
  - Delete is gated by a confirmation dialog in the UI (OQ-2 decision, 2026-12-04); the delete API stays unconfirmed.

**Recommended first epic:** Start with **E01 (`epic-task-creation-and-listing`)** because it establishes the runnable FastAPI + SQLite + HTML/CSS/JS vertical slice and live count bar that E02 extends.

## Deferred Decisions and Risks

| ID | Deferred Decision / Open Question | Owner | Needed By |
| --- | --- | --- | --- |
| **OQ-1** | ~~Two-way completion toggle vs one-way.~~ **Resolved 2026-12-04:** two-way toggle approved. | Project Owner | Resolved |
| **OQ-2** | ~~Immediate delete vs confirmation.~~ **Resolved 2026-12-04:** confirmation dialog before delete (changed from proposed default). | Project Owner | Resolved |
| **OQ-3** | ~~Package layout.~~ **Resolved 2026-12-04:** `task_manager/` + `tests/task_manager/` approved; Pytest suite created and executed. | Project Owner | Resolved |

### Initiative-Level Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Missing Python dependencies in `.venv` (`fastapi`, `uvicorn`, `pytest`, `httpx`) | Cannot run app or tests until installed | Document exact `requirements.txt` / `.venv` install step in Architecture & Development Plan; confirm approval before running installs. |
| SQLite file accidentally committed to git | Pollutes repo with local runtime data | Add `*.db` / `mini_task_manager.db` to `.gitignore` during Story 1.1. |
| Accidental edits to `todo.py` or `main` branch | Violates `AGENTS.md` and sponsor constraint | Create a dedicated branch (`initiative/mini-task-manager`) off `main` before implementation and keep all new code inside `task_manager/` and `tests/`. |
