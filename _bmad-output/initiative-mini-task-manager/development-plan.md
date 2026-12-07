---
title: "Mini Task Management Application — Development Plan"
status: complete
created: "2026-12-04"
updated: "2026-12-04"
---

# Mini Task Management Application — Development Plan

This plan sequences implementation, testing, code review, and epic closure for `initiative-mini-task-manager` under the BMAD v7 delivery workflow. **Status (2026-12-04): project closure complete — all 5 stories are `done`, both epics are accepted, ADRs and contract reconciliation are written, and all justified deferred technical items are implemented and verified.**

## 1. Pre-Implementation Setup (Upon Approval)

1. **Open questions — resolved by the Project Owner on 2026-12-04:**
   - `OQ-1`: Two-way completion toggle (`pending` ↔ `completed`) — **approved**.
   - `OQ-2`: **Changed:** a confirmation dialog is shown before a task is permanently deleted (UI-only; the delete API stays unconfirmed).
   - `OQ-3`: `task_manager/` + `tests/task_manager/` **approved**; Pytest suite is created and executed; dependencies install in `.venv`.
2. **Refined Stories:** all 5 story files are `refined: true` (done 2026-12-04).
3. **Git branch hygiene (`AGENTS.md` policy):**
   - Never commit directly to `main`, and keep `initiative/cli-todo` untouched.
   - Create a fresh branch off `main` (`initiative/mini-task-manager`) while leaving `todo.py`, `todos.json`, and existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`) unmodified.
4. **Python environment (`.venv`):**
   - `requirements.txt` with `fastapi`, `uvicorn[standard]`, `pytest`, `httpx` (plus `PyYAML` installed in `.venv` for contract/BMAD verification).
   - Dependencies installed into existing `.venv/` (Python 3.12.3).
   - Add `*.db` (plus `*.db-journal`, `*.db-wal`, `*.db-shm`) to `.gitignore`.

## 2. Epic & Story Execution Order

Each story is executed via `bmad-build` in dependency order, keeping each slice vertically runnable and verifiable:

| Order | Epic | Story Ref | Story Title | Key Deliverables | Depends On |
| --- | --- | --- | --- | --- | --- |
| 1 | E01 | `1.1` | Create tasks and view all persisted tasks | `requirements.txt`, `.gitignore` (`*.db`), `task_manager/{__init__,database,schemas,repository,routes,main}.py`, `task_manager/static/{index.html,styles.css,app.js}`, `GET/POST /api/tasks`, `tests/task_manager/{conftest,test_tasks_create_list}.py` | Approval |
| 2 | E01 | `1.2` | Display live pending and completed task counts | SQLite `counts` aggregation in `repository.py`, `TaskCounts` in `GET /api/tasks`, live summary bar (`Pending` / `Completed` / `Total`) in `index.html` + `app.js` + `styles.css`, count tests in `test_tasks_create_list.py` | `1.1` |
| — | **E01 Gate** | — | Epic 1 Review & Retrospective | Verified inside Epic 2 Gate & Project Closure | `1.2` |
| 3 | E02 | `2.1` | Update existing task title and description | `GET/PATCH /api/tasks/{task_id}`, `TaskUpdate` schema validation, inline Edit/Save/Cancel UI controls, `tests/task_manager/test_tasks_lifecycle.py` (update cases) | `1.1` |
| 4 | E02 | `2.2` | Mark tasks as completed and toggle status | `PATCH /api/tasks/{task_id}/complete` + `completed` handling in `PATCH /api/tasks/{task_id}`, `completed_at` persistence, checkbox/completed styling + count refresh, completion tests in `test_tasks_lifecycle.py` | `1.2`, `2.1` |
| 5 | E02 | `2.3` | Delete tasks permanently with live count sync | `DELETE /api/tasks/{task_id}` (`204`/`404`), UI Delete button gated by a confirmation dialog + empty-state/count sync, delete & full-lifecycle tests in `test_tasks_lifecycle.py` | `1.2`, `2.2` |
| — | **E02 Gate & Closure** | — | Epic 2 Review, Retrospective & Project Closure | `bmad-code-review`, `bmad-retrospective`, ADRs (`docs/decisions/`), JS UI test suite (`npm test`), hardening fixes, final verification | `2.3` |

## 3. Verification & Quality Strategy

- **Automated Pytest Suite (`tests/task_manager/`):**
  - Isolated temporary SQLite database per test (`tmp_path` + `create_app(db_path=...)`), guaranteeing zero cross-test pollution and zero mutation of local dev DB.
  - Covers: CRUD + counts, validation failures (`422` including strict unknown PATCH fields and ID boundaries), missing resources (`404`), restart persistence, lifespan-less initialization, SQLite busy-lock (`503`) / error (`500`) handling, concurrent request safety, OpenAPI-vs-`contract.yaml` parity, and exact count conservation (`pending + completed == total`).
  - Executed via `.venv/bin/python -m pytest tests/task_manager`.
- **Automated JavaScript UI Test Suite (`tests/task_manager/js/`):**
  - Zero-dependency Node 22 built-in test runner (`npm test` -> `node --test tests/task_manager/js/*.test.mjs`) loading real `task_manager/static/app.js` and validating element IDs against `task_manager/static/index.html`.
  - Covers: initial load, counts, validation by code points, create+reload failure, inline edit/cancel/Escape/focus/CRLF diff, toggle lock/rollback, delete confirm/cancel/404/focus, stale-load race guards, and independent `#form-error` / `#list-error` banners.
- **Real Browser Walkthrough:**
  - Verified against a live `uvicorn` server on a throwaway SQLite DB: create, validation error, inert HTML rendering, toggle/reload/untick, edit/validation/save/focus/Escape-cancel, delete while another row edits, empty state on delete all, reload persistence, latency < 10 ms median, and zero console/network errors.
- **Legacy Isolation Check:**
  - `git diff` confirms `todo.py`, `todos.json`, and existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`) are completely unmodified (acknowledging the accepted 5-line BMAD metadata file `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` added in `a381436`).

## 4. BMAD Workflow Mapping

| BMAD Phase | Skill / Agent | Artifact Produced | Status |
| --- | --- | --- | --- |
| 1. Initiative Setup | `bmad` (`references/initiative.md`) | `initiative-mini-task-manager/` + `active_initiative` | Complete |
| 2. Requirement Analysis | Mary (`bmad-agent-analyst`) | `requirements-mini-task-manager/requirements-mini-task-manager.md` | Complete (Final) |
| 3. Product Requirements | John (`bmad-agent-pm`) | `prd-mini-task-manager/prd-mini-task-manager.md` | Complete (Final) |
| 4. Technical Architecture | Winston (`bmad-agent-architect`) | `arch-spine-mini-task-manager/{arch-spine-mini-task-manager.md,contract.yaml}` | Complete (Final) |
| 5. Epics, Stories & ACs | Sofia (`bmad-agent-po`) | `initiative-mini-task-manager.md`, `.memlog.md`, `tickets/tickets.toml`, 2 Epics, 5 Refined Stories | Complete (Final) |
| 6. Implementation Plan | Amelia (`bmad-agent-dev`) | `development-plan.md` | Complete (Final) |
| 7. Story Implementation | `bmad-build` (per story `1.1` → `2.3`) | `task_manager/*`, `tests/task_manager/*`, `story-*-plan.md` | Complete (all 5 stories built, reviewed, committed; tickets `done`) |
| 8. Code Review & Retro | `bmad-code-review`, `bmad-retrospective` | `epic-task-lifecycle-management-retrospective.md` (with Final Closure Addendum; Epic 1 verified inside it) | Complete (Accepted) |
| 9. Final Project Closure | ADRs, Hardening & Closure | `docs/decisions/adr-*.md`, `package.json`, `tests/task_manager/js/*`, hardened backend/UI, `AGENTS.md`, `deferred-work.md` | Complete |
