---
type: epic
title: "Task creation, listing, and live counts"
parent: initiative-mini-task-manager
covers:
  - R1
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

# Task creation, listing, and live counts

## Description

Delivers the opening vertical slice of the Mini Task Management Application (`E01`): FastAPI application factory, SQLite `tasks` schema initialization, `POST /api/tasks` and `GET /api/tasks` endpoints, static HTML/CSS/JS web interface, live pending/completed summary counts, and the Pytest `TestClient` harness.

## Outcome

A local user can launch the web app, create new tasks with validated titles and optional descriptions, view all saved tasks reliably across page reloads and server restarts, and read exact pending and completed task counts at a glance (`OKR-1`, `OKR-2`, `OKR-3`).

## Requirements

- **R1 (parent R1 / BR-1):** A user can create a new pending task with a required trimmed title (1–200 chars) and optional description (0–1,000 chars) via `POST /api/tasks` and the web form, receiving HTTP `201` on success or HTTP `422` on invalid input without altering stored data.
- **R2 (parent R1 / BR-2):** A user can view all stored tasks in deterministic newest-first (`id DESC`) order via `GET /api/tasks` and the browser task list, with empty-state messaging when zero tasks exist and durable persistence across restarts.
- **R3 (parent R1 / BR-6):** `GET /api/tasks` returns server-derived `counts` (`pending`, `completed`, `total`) matching exact SQLite row counts, and the web UI renders and refreshes pending and completed task counts on initial load and after every task creation (`OKR-2`).
- **R4 (parent R1 / OKR-1, OKR-3):** Automated Pytest tests (`tests/task_manager/test_tasks_create_list.py`) verify creation, listing, validation, persistence across app restarts, and exact count conservation using an isolated temporary SQLite database.

## Constraints

- Inherited from initiative: `C1` (`INV-1` non-empty title validation), `C2` (`INV-2` SQLite durability), `C3` (`INV-3` exact count conservation), `C4` (`INV-4` parameterized SQL + `textContent` rendering), `C5` (`INV-5` leave `todo.py` and `initiative-cli-todo` untouched).
- Architecture decisions: `AD-1` (app factory + `TASK_MANAGER_DB_PATH`), `AD-2` (`sqlite3` repository), `AD-3` (server-derived counts), `AD-4` (OpenAPI REST contract), `AD-5` (static HTML/CSS/JS served by FastAPI), `AD-6` (`task_manager/` package layout), `AD-7` (Pytest + `TestClient`).

## Done when

- `POST /api/tasks` and `GET /api/tasks` match `contract.yaml` and pass 100% of E01 Pytest cases (`OKR-1`).
- Pending and completed counts match SQLite rows with zero drift on empty state, after multiple creations, and after reload (`OKR-2`).
- Local API responses stay under 100 ms median and UI loads cleanly with zero browser console errors (`OKR-3`).
- `todo.py` and existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`) remain completely unchanged (acknowledging `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` added by tooling commit `a381436`).

## Boundaries

- Belongs to `epic-task-lifecycle-management` (`E02`): editing existing task title/description, marking tasks completed/pending, and deleting tasks.
- Local non-goals: search/filtering, pagination, user authentication, or frontend build tools.

## References

- parent — _bmad-output/initiative-mini-task-manager/initiative-mini-task-manager.md, Requirements
- prd — _bmad-output/initiative-mini-task-manager/prd-mini-task-manager/prd-mini-task-manager.md, Epic map (E01)
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-1..AD-7 & Structural seed
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, GET/POST /api/tasks

## Notes

- Decision (2026-12-04): Folded FastAPI app bootstrap, SQLite schema init, `.gitignore` update for `*.db`, `requirements.txt`, and Pytest harness into Story 1.1 rather than creating a standalone setup story.
- Decision (2026-12-04): Skipped separate `prd-epic` and `ux-epic` runs because the Initiative PRD and Architecture Spine already settle all rules, API payloads, and UI states for this local app.
