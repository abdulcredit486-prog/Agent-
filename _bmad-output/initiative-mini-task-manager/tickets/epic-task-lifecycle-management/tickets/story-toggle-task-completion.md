---
id: 2
type: story
title: "Mark tasks as completed and toggle status"
parent: epic-task-lifecycle-management
covers:
  - R2
  - R4
sources: []
companions: []
after:
  - "1.2"
  - 1
refined: true
hitl: false
risk: low
---

# Mark tasks as completed and toggle status

## Description

Enables marking pending tasks as completed (and toggling completed tasks back to pending) via `PATCH /api/tasks/{task_id}/complete` (and `PATCH /api/tasks/{task_id}`) with visual status styling and immediate synchronization of pending and completed counts. Advances `epic-task-lifecycle-management` by fulfilling `BR-4` and `BR-6`.

## Requirements

1. **Mark a pending task as completed via API** (`R2`)
   **Given** a pending task exists (`id = 1`, `completed = false`, `completed_at = null`)
   **When** a client sends `PATCH /api/tasks/1/complete` (with no body or `{"completed": true}`)
   **Then** the server returns HTTP `200 OK` with `completed: true` and a non-null ISO-8601 UTC `completed_at` timestamp
   **And** `GET /api/tasks` reflects `counts.pending` decremented by 1 and `counts.completed` incremented by 1.

2. **Toggle a completed task back to pending** (`R2`)
   **Given** task `id = 1` is currently completed (`completed = true`)
   **When** a client sends `PATCH /api/tasks/1/complete` with `{"completed": false}` (or `PATCH /api/tasks/1` with `{"completed": false}`)
   **Then** the server returns HTTP `200 OK` with `completed: false` and `completed_at: null`
   **And** `GET /api/tasks` reflects `counts.pending` incremented by 1 and `counts.completed` decremented by 1.

3. **Missing task returns 404** (`R2`)
   **Given** task `id = 999` does not exist
   **When** a client sends `PATCH /api/tasks/999/complete`
   **Then** the server returns HTTP `404 Not Found`
   **And** stored tasks and counts remain unchanged.

4. **Visual completion toggle and live count sync in UI** (`R2`)
   **Given** a pending task appears in the browser task list with `Pending: 2` and `Completed: 0`
   **When** the user clicks the task's completion toggle control
   **Then** the task row visually transitions to completed styling (checked state + strikethrough), the summary bar updates immediately to `Pending: 1` and `Completed: 1`, and reloading the page preserves both the completed state and counts.

5. **Automated Pytest completion verification** (`R4`)
   **Given** `tests/task_manager/test_tasks_lifecycle.py` uses the isolated SQLite fixture
   **When** Pytest runs the completion test cases
   **Then** mark-completed, toggle-to-pending, idempotent re-complete, `404` handling, `completed_at` lifecycle, and exact count conservation all pass.

## Constraints

- Inherited from `epic-task-lifecycle-management` (`C2`/`INV-2`, `C3`/`INV-3`, `AD-3`, `AD-4`).

## Boundaries

- Must not change: task title/description edit behavior (`Story 2.1`) or create/list behavior (`E01`), or `todo.py` / `initiative-cli-todo`.
- Out of scope for this story: permanent task deletion (`Story 2.3`).

## References

- parent — _bmad-output/initiative-mini-task-manager/tickets/epic-task-lifecycle-management/epic-task-lifecycle-management.md, Requirements
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-3, AD-4, AD-5
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, PATCH /api/tasks/{task_id}/complete

## Notes

- Decision (2026-12-04): OQ-1 — two-way completion toggle (`pending` ↔ `completed`) approved (`RULE-7`).
