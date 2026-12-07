---
type: epic
title: "Task editing, completion, and deletion"
parent: initiative-mini-task-manager
covers:
  - R2
sources:
  - _bmad-output/initiative-mini-task-manager/initiative-mini-task-manager.md
  - _bmad-output/initiative-mini-task-manager/prd-mini-task-manager/prd-mini-task-manager.md
companions:
  - _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md
  - _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml
after: []
refined: true
risk: low
---

# Task editing, completion, and deletion

## Description

Delivers the full task lifecycle management capability (`E02`) on top of `E01`: editing existing tasks' title and description, marking tasks as completed (and toggling back to pending), permanently deleting tasks, and keeping SQLite state and live pending/completed counts synchronized after every mutation.

## Outcome

A local user can modify, complete/uncomplete, and delete any task through the web UI or REST API with immediate SQLite durability, clear error handling for invalid inputs or missing IDs, and zero drift in pending/completed task counts (`OKR-1`, `OKR-2`, `OKR-3`).

## Requirements

- **R1 (parent R2 / BR-3):** A user can update an existing task's title and/or description via `PATCH /api/tasks/{task_id}` and inline edit controls in the UI, preserving validation rules (`422` on blank/oversized title, `404` on unknown ID) and updating `updated_at`.
- **R2 (parent R2 / BR-4, BR-6):** A user can mark a pending task as completed (and toggle a completed task back to pending) via `PATCH /api/tasks/{task_id}/complete` (and `PATCH /api/tasks/{task_id}`), persisting `completed` and `completed_at`, visually distinguishing completed tasks in the UI, and immediately updating pending and completed counts.
- **R3 (parent R2 / BR-5, BR-6):** A user can permanently delete a task via `DELETE /api/tasks/{task_id}` (`204 No Content`, `404` on unknown ID) and a UI delete control that first shows a confirmation dialog naming the task; confirming removes it from SQLite and the rendered list and immediately updates pending and completed counts, while cancelling leaves the task and counts unchanged.
- **R4 (parent R2 / OKR-1, OKR-2):** Automated Pytest tests (`tests/task_manager/test_tasks_lifecycle.py`) verify update, completion toggle, delete, `404`/`422` failure paths, and count conservation across full CRUD lifecycles.

## Constraints

- Inherited from initiative: `C1` (`INV-1`), `C2` (`INV-2`), `C3` (`INV-3`), `C4` (`INV-4`), `C5` (`INV-5`).
- Architecture decisions: `AD-2` (`sqlite3` repository), `AD-3` (server-derived counts refresh), `AD-4` (`PATCH /api/tasks/{id}`, `PATCH /api/tasks/{id}/complete`, `DELETE /api/tasks/{id}`), `AD-5` (safe DOM rendering via `textContent`), `AD-7` (Pytest `TestClient` suite).

## Done when

- Update, completion toggle, and delete endpoints match `contract.yaml` and pass 100% of E02 Pytest cases (`OKR-1`).
- Pending and completed counts remain exact after every consecutive create, edit, toggle, delete, and browser reload (`OKR-2`).
- Local API mutation latency stays under 100 ms median with zero browser console errors (`OKR-3`).
- `todo.py` and existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`) remain completely unchanged (acknowledging `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` added by tooling commit `a381436`).

## Boundaries

- Belongs to `epic-task-creation-and-listing` (`E01`): FastAPI app bootstrap, SQLite schema creation, `POST /api/tasks`, `GET /api/tasks`, initial task list, and initial count summary bar.
- Local non-goals: soft-delete / undo trash bin, bulk operations, or task filtering.

## References

- parent — _bmad-output/initiative-mini-task-manager/initiative-mini-task-manager.md, Requirements
- prd — _bmad-output/initiative-mini-task-manager/prd-mini-task-manager/prd-mini-task-manager.md, Epic map (E02)
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-2..AD-7
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, PATCH/DELETE /api/tasks/{task_id}

## Notes

- Decision (2026-12-04): Ordered E02 stories sequentially (`2.1 update` → `2.2 complete` → `2.3 delete`) because all three touch `routes.py`, `repository.py`, and `app.js` in the same shared code lane.
- Decision (2026-12-04): OQ-1 — two-way completion toggle approved (Story 2.2).
- Decision (2026-12-04): OQ-2 — a confirmation dialog is shown before deleting (Story 2.3); changed from the proposed immediate delete. The delete API stays unconfirmed.
