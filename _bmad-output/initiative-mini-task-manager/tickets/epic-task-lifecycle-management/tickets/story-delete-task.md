---
id: 3
type: story
title: "Delete tasks permanently with live count sync"
parent: epic-task-lifecycle-management
covers:
  - R3
  - R4
sources: []
companions: []
after:
  - "1.2"
  - 2
refined: true
hitl: false
risk: low
---

# Delete tasks permanently with live count sync

## Description

Enables permanently deleting any pending or completed task via `DELETE /api/tasks/{task_id}` and a UI delete control that asks for confirmation in a dialog first, keeping SQLite and live pending/completed counts exact. Completes `epic-task-lifecycle-management` (`BR-5`, `BR-6`) and finalizes the MVP lifecycle.

## Requirements

1. **Delete an existing task via API** (`R3`)
   **Given** a pending task (`id = 1`) and a completed task (`id = 2`) exist in SQLite (`counts`: `pending=1, completed=1, total=2`)
   **When** a client sends `DELETE /api/tasks/1`
   **Then** the server returns HTTP `204 No Content`
   **And** `GET /api/tasks/1` returns HTTP `404 Not Found`
   **And** `GET /api/tasks` returns only task `2` with `counts: {"pending": 0, "completed": 1, "total": 1}`.

2. **Delete a completed task updates completed count** (`R3`)
   **Given** only completed task `id = 2` remains (`counts`: `pending=0, completed=1, total=1`)
   **When** a client sends `DELETE /api/tasks/2`
   **Then** the server returns HTTP `204 No Content`
   **And** `GET /api/tasks` returns `tasks: []` and `counts: {"pending": 0, "completed": 0, "total": 0}`.

3. **Delete unknown task returns 404** (`R3`)
   **Given** task `id = 999` does not exist
   **When** a client sends `DELETE /api/tasks/999`
   **Then** the server returns HTTP `404 Not Found`
   **And** no existing tasks or counts are altered.

4. **Confirmation dialog appears before any delete request** (`R3`, `RULE-6`)
   **Given** the browser displays 1 pending task titled "Pay rent" and 1 completed task (`Pending: 1`, `Completed: 1`)
   **When** the user clicks `Delete` on "Pay rent"
   **Then** a confirmation dialog appears that names "Pay rent" and asks the user to confirm permanent deletion
   **And** no `DELETE` request is sent until the user confirms.

5. **Cancelling the dialog leaves everything unchanged** (`R3`, `RULE-6`)
   **Given** the confirmation dialog for "Pay rent" is showing
   **When** the user cancels or dismisses the dialog
   **Then** "Pay rent" stays in the list, the summary bar still shows `Pending: 1` and `Completed: 1`, and no `DELETE` request was sent
   **And** reloading the page still shows "Pay rent".

6. **Confirming deletes the task with immediate count update** (`R3`, `RULE-6`)
   **Given** the confirmation dialog for "Pay rent" is showing
   **When** the user confirms
   **Then** the task disappears from the list immediately and the summary bar updates to `Pending: 0` and `Completed: 1`
   **And** reloading the page confirms the task stays deleted
   **And** deleting the final remaining task (after confirming) shows the empty-state message with `Pending: 0`, `Completed: 0`.

7. **Automated Pytest end-to-end lifecycle verification** (`R4`)
   **Given** `tests/task_manager/test_tasks_lifecycle.py` uses the isolated SQLite fixture
   **When** Pytest runs the full suite across `tests/task_manager/`
   **Then** delete pending, delete completed, delete missing (`404`), and a full create → edit → complete → uncomplete → delete sequence all pass with exact count conservation at every step
   **And** the delete API remains unconfirmed (confirmation is a UI-only rule).

## Constraints

- Inherited from `epic-task-lifecycle-management` (`C2`/`INV-2`, `C3`/`INV-3`, `C5`/`INV-5`, `AD-3`, `AD-4`, `AD-7`).

## Boundaries

- Must not change: `todo.py`, `todos.json`, `_bmad-output/initiative-cli-todo/`.
- Out of scope for this story: soft-delete/undo trash or bulk delete.

## References

- parent — _bmad-output/initiative-mini-task-manager/tickets/epic-task-lifecycle-management/epic-task-lifecycle-management.md, Requirements
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-3, AD-4, AD-5, AD-7
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, DELETE /api/tasks/{task_id}

## Notes

- Decision (2026-12-04): OQ-2 — a confirmation dialog is required before delete (changed from the proposed immediate delete).
- Assumption: The dialog is the browser's native confirmation dialog (`window.confirm`) naming the task (`A-4`).
