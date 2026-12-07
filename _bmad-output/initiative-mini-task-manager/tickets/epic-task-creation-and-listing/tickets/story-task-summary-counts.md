---
id: 2
type: story
title: "Display live pending and completed task counts"
parent: epic-task-creation-and-listing
covers:
  - R3
  - R4
sources: []
companions: []
after:
  - 1
refined: true
hitl: false
risk: low
---

# Display live pending and completed task counts

## Description

Exposes SQLite-derived `pending`, `completed`, and `total` task counts from `GET /api/tasks` and renders a prominent live summary counter bar in the web UI. Advances `epic-task-creation-and-listing` by fulfilling live progress visibility (`BR-6`, `OKR-2`) with zero count drift.

## Requirements

1. **Zero counts on empty database** (`R3`)
   **Given** the SQLite `tasks` table contains 0 rows
   **When** a client requests `GET /api/tasks`
   **Then** `counts` in the response equals `{"pending": 0, "completed": 0, "total": 0}`.

2. **Accurate server-derived counts for mixed task states** (`R3`)
   **Given** the SQLite `tasks` table holds 2 pending tasks and 1 completed task
   **When** a client requests `GET /api/tasks`
   **Then** `counts` equals `{"pending": 2, "completed": 1, "total": 3}`
   **And** `counts.pending + counts.completed == counts.total == len(tasks)`.

3. **Live UI count updates without page reload** (`R3`)
   **Given** the user opens `GET /` with 0 tasks (summary bar shows `Pending: 0` and `Completed: 0`)
   **When** the user creates two new tasks through the create form
   **Then** the summary bar updates immediately to `Pending: 2` and `Completed: 0` without a full page refresh
   **And** reloading the page continues to display `Pending: 2` and `Completed: 0`.

4. **Validation failures do not alter counts** (`R3`)
   **Given** the summary bar shows `Pending: 1` and `Completed: 0`
   **When** the user submits a blank task title
   **Then** the UI displays a clear validation error message
   **And** the summary bar still shows `Pending: 1` and `Completed: 0`.

5. **Automated Pytest count conservation checks** (`R4`)
   **Given** the isolated Pytest suite in `tests/task_manager/test_tasks_create_list.py`
   **When** Pytest runs count verification tests
   **Then** empty counts, post-create counts, and mixed pending/completed SQLite counts all pass with exact conservation (`pending + completed == total`).

## Constraints

- Inherited from `epic-task-creation-and-listing` (`C3`/`INV-3`, `AD-3` server-derived single source of truth).

## Boundaries

- Must not change: `POST /api/tasks` validation semantics from `Story 1.1`, or `todo.py` / `initiative-cli-todo`.
- Out of scope for this story: interactive UI controls to complete or delete tasks (delivered in `E02` Stories `2.2` and `2.3`, which reuse this count bar).

## References

- parent — _bmad-output/initiative-mini-task-manager/tickets/epic-task-creation-and-listing/epic-task-creation-and-listing.md, Requirements
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-3
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, TaskCounts & TaskListResponse
