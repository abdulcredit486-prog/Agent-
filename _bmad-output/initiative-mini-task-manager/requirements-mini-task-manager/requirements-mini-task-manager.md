---
title: "Mini Task Management Application — Requirement Analysis"
template: brd
version: 1.4.0
status: final
created: "2026-12-04"
updated: "2026-12-04"
---

# Mini Task Management Application — Requirement Analysis

## Summary

This analysis defines the business requirements, rules, scope boundaries, and verification criteria for the **Mini Task Management Application** (`initiative-mini-task-manager`). The application replaces ad-hoc notes and command-line-only task tracking with a lightweight, local-first web application backed by persistent SQLite storage, enabling a user to create, view, update, complete, and delete tasks while continuously seeing live pending and completed task counts.

## Objectives

1. **Full personal task lifecycle in a browser:** Give the user a fast, self-contained local web interface to capture, review, modify, complete, and remove tasks without external services or accounts.
2. **Reliable local persistence:** Ensure every task state change survives server restarts and browser refreshes with zero data loss.
3. **Instant progress visibility:** Surface accurate pending and completed task counts at all times so the user can gauge remaining work at a glance.
4. **End-to-end BMAD workflow validation:** Exercise the full BMAD v7 delivery cycle (Analysis → PRD → Architecture → Epics/Stories → Build → Review → Retrospective) cleanly alongside—without altering—the existing `initiative-cli-todo` and `todo.py`.

## Stakeholders

| Stakeholder | Role | Interest / Responsibility |
| --- | --- | --- |
| Project Owner (User) | Sponsor & Primary User | Defines scope, approves planning artifacts, verifies end-to-end usability and BMAD workflow fidelity |
| Delivery Team (BMAD Agents) | Analyst, PM, Architect, PO, Developer | Produces aligned planning contracts, implements stories sequentially, validates with Pytest |

## Scope

### In Scope

- Create new tasks (required title; optional description).
- View all tasks in a clear list showing title, description (if present), status (`pending` or `completed`), and timestamps.
- Update existing tasks (edit title and/or description).
- Mark tasks as completed and toggle them back to pending.
- Delete tasks permanently, only after the user confirms in a confirmation dialog (Cancel leaves the task untouched).
- Display live counts of pending tasks and completed tasks, kept in sync after every create, update, completion toggle, and delete action.
- Local SQLite database persistence and automated Pytest API/persistence test coverage.

### Out of Scope (Non-Goals)

- Multi-user authentication, user accounts, or role-based access control.
- Cloud hosting, external databases, or third-party sync (Jira, Trello, Notion).
- Subtasks, due-date reminders, recurring schedules, file attachments, or email/push notifications.
- Any modification to `todo.py`, `todos.json`, or `_bmad-output/initiative-cli-todo/`.

## Current and Future Process

```mermaid
flowchart LR
    subgraph Today
        A1[User runs CLI todo.py or uses ad-hoc notes] --> A2[Cannot edit or delete tasks; no counts summary]
        A2 --> A3[No visual overview of pending vs completed work]
    end
    subgraph Future
        B1[User opens Mini Task Manager web app] --> B2[Sees task list + live pending/completed counts]
        B2 --> B3[Creates, edits, completes, or deletes tasks]
        B3 --> B4[Changes persist in SQLite and UI updates immediately]
    end
```

## Business Requirements

| ID | Requirement (Outcome) | Owner | Source | Priority | Verification |
| --- | --- | --- | --- | --- | --- |
| **BR-1** | A user can create a new task with a non-empty title (and optional description) and see it immediately persisted as pending. | Project Owner | Initiative Request | Must | Create task via UI and API; reload page and confirm task persists as pending. |
| **BR-2** | A user can view all stored tasks in a deterministic order with each task's title, optional description, and completion status visible. | Project Owner | Initiative Request | Must | Seed multiple tasks (pending and completed); verify all appear accurately on load and refresh. |
| **BR-3** | A user can update an existing task's title and/or description and retain the updated values across reloads. | Project Owner | Initiative Request | Must | Edit a task; reload page and confirm new title/description persist without altering other tasks. |
| **BR-4** | A user can mark a pending task as completed and toggle a completed task back to pending, with clear visual distinction. | Project Owner | Initiative Request; OQ-1 decision (2026-12-04) | Must | Toggle task completion both ways; verify status changes in UI and persists after reload. |
| **BR-5** | A user can permanently delete an existing task, after explicitly confirming in a confirmation dialog, so it no longer appears in the list or database. | Project Owner | Initiative Request; OQ-2 decision (2026-12-04) | Must | Click delete and cancel the dialog: task remains. Click delete and confirm: task is removed immediately and stays absent after reload. |
| **BR-6** | A user always sees accurate counts of pending tasks and completed tasks that update immediately after every mutation. | Project Owner | Initiative Request | Must | Perform create, complete, uncomplete, edit, and delete actions; verify pending + completed counts always match stored tasks. |

## Business Rules

- **RULE-1 — Non-empty task title:** Every task must have a non-empty title after trimming leading/trailing whitespace (max 200 characters); blank or whitespace-only titles are rejected with a clear validation error.
- **RULE-2 — Default pending state:** Newly created tasks always start with status `pending` (`completed = false`).
- **RULE-3 — Exact count conservation:** At all times, `pending_count` equals the exact number of stored tasks with `completed = false`, `completed_count` equals the exact number with `completed = true`, and `pending_count + completed_count = total_count`.
- **RULE-4 — Existing task required for mutations:** Updating, completing, or deleting a non-existent task ID returns a clean "not found" response without mutating any other record.
- **RULE-5 — Isolation from legacy CLI tool:** The Mini Task Management Application stores its code, SQLite database, and artifacts independently from `todo.py` and `todos.json` so the existing CLI to-do app continues working unchanged.
- **RULE-6 — Confirm before delete:** The web UI never sends a delete request until the user confirms in a confirmation dialog that names the task; cancelling or dismissing the dialog leaves the task and all counts unchanged. The `DELETE /api/tasks/{id}` API itself stays a plain, unconfirmed endpoint.
- **RULE-7 — Two-way completion:** A task can be toggled between `pending` and `completed` any number of times; returning to `pending` clears its completion timestamp.

## Constraints and Assumptions

### Constraints

- **Technology stack (fixed by sponsor):** Python 3.12, FastAPI, SQLite (`sqlite3` stdlib), plain HTML/CSS/JavaScript (no frontend build toolchain), and Pytest.
- **Repository policy (`AGENTS.md`):** Work on a dedicated feature branch (never commit directly to `main`), never commit `.venv/`, secrets, `.env`, or runtime database files.
- **Local-first execution:** Must run locally with a single command (`uvicorn`) and require no external services.

### Assumptions

- **A-1:** Single local user workspace (no authentication required).
- **A-2:** SQLite database file lives in a configurable path (defaulting to a local gitignored `.db` file such as `mini_task_manager.db`, overridable via environment variable for isolated Pytest runs).
- **A-3:** Task descriptions are optional plain text (max 1,000 characters); HTML output is escaped to prevent XSS.
- **A-4:** The delete confirmation is the browser's native confirmation dialog (`window.confirm`), naming the task being deleted.

## Traceability

| BR ID | PRD Reference | Architecture Reference | Epic / Stories | Verification |
| --- | --- | --- | --- | --- |
| BR-1 | E01, UJ-1, OKR-1 | AD-1, AD-2, AD-4, `POST /api/tasks` | E01 / Story 1.1 | Pytest + Manual UI |
| BR-2 | E01, UJ-1, OKR-1 | AD-1, AD-2, AD-5, `GET /api/tasks` | E01 / Story 1.1 | Pytest + Manual UI |
| BR-3 | E02, UJ-2, OKR-1 | AD-4, AD-5, `PATCH /api/tasks/{id}` | E02 / Story 2.1 | Pytest + Manual UI |
| BR-4 | E02, UJ-2, OKR-1 | AD-2, AD-4, `PATCH /api/tasks/{id}/complete` | E02 / Story 2.2 | Pytest + Manual UI |
| BR-5 | E02, UJ-3, OKR-1 | AD-4, AD-5, `DELETE /api/tasks/{id}` | E02 / Story 2.3 | Pytest + Manual UI (confirm dialog) |
| BR-6 | E01, E02, UJ-1..3, OKR-2 | AD-3, `GET /api/tasks` (`counts`) | E01 / Story 1.2 + E02 / Stories 2.2–2.3 | Pytest + Manual UI |

## Open Questions

None. All open questions are resolved (see Decisions below).

### Decisions (2026-12-04, Project Owner)

| ID | Decision |
| --- | --- |
| OQ-1 | **Approved:** users can toggle tasks between completed and pending (`RULE-7`). |
| OQ-2 | **Changed from proposal:** a confirmation dialog is shown before a task is permanently deleted (`RULE-6`, `BR-5`). |
| OQ-3 | **Approved:** `task_manager/` for application code, `tests/task_manager/` for tests; Pytest suite is created and executed; dependencies install in the project `.venv`. |

## Approval

| Name | Role | Decision | Date |
| --- | --- | --- | --- |
| Project Owner | Sponsor | Approved with decisions above | 2026-12-04 |
