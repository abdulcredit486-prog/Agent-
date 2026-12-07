---
id: 1
type: story
title: "Create tasks and view all persisted tasks"
parent: epic-task-creation-and-listing
covers:
  - R1
  - R2
  - R4
sources: []
companions: []
after: []
refined: true
hitl: false
risk: low
---

# Create tasks and view all persisted tasks

## Description

Delivers the runnable FastAPI + SQLite + HTML/CSS/JS vertical slice for capturing and viewing tasks. Advances `epic-task-creation-and-listing` by establishing the configurable SQLite schema, `POST /api/tasks` and `GET /api/tasks` endpoints, web create form and task list, and isolated Pytest API tests.

## Requirements

1. **Create a valid task via API** (`R1`)
   **Given** the FastAPI app is running against an initialized SQLite database
   **When** a client sends `POST /api/tasks` with `{"title": "Buy groceries", "description": "Milk and bread"}`
   **Then** the server returns HTTP `201 Created` with a JSON task containing an integer `id`, trimmed `title`, `description`, `completed: false`, `created_at`, `updated_at`, and `completed_at: null`
   **And** the task is committed to the SQLite `tasks` table.

2. **Reject blank or oversized titles** (`R1`)
   **Given** the FastAPI app is running with `N` tasks stored
   **When** a client sends `POST /api/tasks` with an empty or whitespace-only `title` (`""` or `"   "`) or a `title` exceeding 200 characters
   **Then** the server returns HTTP `422 Unprocessable Entity`
   **And** the SQLite `tasks` table still contains exactly `N` tasks.

3. **View all tasks in deterministic order across restarts** (`R2`)
   **Given** two tasks have been created in sequence ("Task A", then "Task B")
   **When** a fresh app instance points to the same SQLite database and handles `GET /api/tasks`
   **Then** the server returns HTTP `200 OK` with both tasks in `tasks` ordered newest-first (`id DESC`)
   **And** every field matches what was persisted before restart.

4. **Create and view tasks safely in the web UI** (`R1`, `R2`)
   **Given** a user opens `GET /` in a browser with no tasks stored
   **When** the page loads, it displays an empty-state message; the user submits a new task with title `"Review <script>alert(1)</script>"` and optional description
   **Then** the task appears immediately in the list with its text rendered safely (no script execution), the form resets, and reloading the page still shows the task.

5. **Automated Pytest verification** (`R4`)
   **Given** `tests/task_manager/conftest.py` provides an isolated `tmp_path` SQLite database and `TestClient`
   **When** Pytest runs `tests/task_manager/test_tasks_create_list.py`
   **Then** tests for creation, optional description default, whitespace trimming, `422` validation, empty list, newest-first ordering, and persistence across fresh app instances all pass.

## Constraints

- Inherited from `epic-task-creation-and-listing` (`C1`–`C5`, `AD-1`, `AD-2`, `AD-4`, `AD-5`, `AD-6`, `AD-7`).
- Add `*.db` to `.gitignore` so local SQLite files are never committed.

## Boundaries

- Must not change: `todo.py`, `todos.json`, `_bmad-output/initiative-cli-todo/`.
- Out of scope for this story: dedicated live summary count bar (`Story 1.2`), task editing (`Story 2.1`), completion toggling (`Story 2.2`), and task deletion (`Story 2.3`).

## References

- parent — _bmad-output/initiative-mini-task-manager/tickets/epic-task-creation-and-listing/epic-task-creation-and-listing.md, Requirements
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-1..AD-7 & Structural seed
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, GET/POST /api/tasks

## Notes

- Decision (2026-12-04): OQ-3 — `task_manager/` and `tests/task_manager/` approved; Pytest suite is created and executed; dependencies install into the project `.venv`.
