---
id: 1
type: story
title: "Update existing task title and description"
parent: epic-task-lifecycle-management
covers:
  - R1
  - R4
sources: []
companions: []
after:
  - "1.1"
refined: true
hitl: false
risk: low
---

# Update existing task title and description

## Description

Enables editing an existing task's title and/or description via `PATCH /api/tasks/{task_id}` (and `GET /api/tasks/{task_id}`) plus inline edit controls in the web UI. Advances `epic-task-lifecycle-management` by fulfilling `BR-3` with validation, `404` handling, and SQLite durability.

## Requirements

1. **Update task title and description via API** (`R1`)
   **Given** a task exists with `id = 1`, `title = "Draft spec"`, and `description = "Initial"`
   **When** a client sends `PATCH /api/tasks/1` with `{"title": "Finalize spec", "description": "Reviewed"}`
   **Then** the server returns HTTP `200 OK` with the updated `title`, `description`, an updated `updated_at` timestamp, and unchanged `id`, `completed`, and `created_at`
   **And** `GET /api/tasks/1` and `GET /api/tasks` return the updated values after reload.

2. **Partial updates preserve unspecified fields** (`R1`)
   **Given** a task exists with `title = "Write report"` and `description = "Q4 numbers"`
   **When** a client sends `PATCH /api/tasks/1` with `{"title": "Write final report"}`
   **Then** the server returns HTTP `200 OK` with `title = "Write final report"` and `description` still equal to `"Q4 numbers"`.

3. **Reject invalid updates and unknown task IDs** (`R1`)
   **Given** task `id = 1` exists and task `id = 999` does not exist
   **When** a client sends `PATCH /api/tasks/1` with `{"title": "   "}` or an empty payload `{}`, or sends `PATCH /api/tasks/999` with `{"title": "Valid"}`
   **Then** invalid payloads return HTTP `422 Unprocessable Entity` without modifying task `1`
   **And** the unknown ID returns HTTP `404 Not Found`.

4. **Inline edit with Save and Cancel in the web UI** (`R1`)
   **Given** a task is visible in the browser task list
   **When** the user clicks `Edit`, changes the title/description, and clicks `Save` (or clicks `Cancel` to discard)
   **Then** clicking `Save` persists the changes via `PATCH /api/tasks/{id}`, updates the task row safely via `textContent`, and retains changes on page reload
   **And** clicking `Cancel` restores the original displayed values without sending a mutation request.

5. **Automated Pytest update verification** (`R4`)
   **Given** `tests/task_manager/test_tasks_lifecycle.py` uses the isolated SQLite fixture
   **When** Pytest runs the update test cases
   **Then** full update, partial update, whitespace trimming, `422` invalid payload, and `404` missing-ID assertions all pass.

## Constraints

- Inherited from `epic-task-lifecycle-management` (`C1`–`C5`, `AD-2`, `AD-4`, `AD-5`, `AD-7`).

## Boundaries

- Must not change: existing create/list/count behavior from `E01`, or `todo.py` / `initiative-cli-todo`.
- Out of scope for this story: completion toggle controls (`Story 2.2`) and delete controls (`Story 2.3`).

## References

- parent — _bmad-output/initiative-mini-task-manager/tickets/epic-task-lifecycle-management/epic-task-lifecycle-management.md, Requirements
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-2, AD-4, AD-5
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, GET/PATCH /api/tasks/{task_id}
