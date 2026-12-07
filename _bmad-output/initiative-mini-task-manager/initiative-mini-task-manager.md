---
type: initiative
title: "Mini Task Management Application"
parent: none
sources:
  - _bmad-output/initiative-mini-task-manager/requirements-mini-task-manager/requirements-mini-task-manager.md
  - _bmad-output/initiative-mini-task-manager/prd-mini-task-manager/prd-mini-task-manager.md
companions:
  - _bmad-output/initiative-mini-task-manager/prd-mini-task-manager/prd-mini-task-manager.md
  - _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md
  - _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml
  - _bmad-output/initiative-mini-task-manager/development-plan.md
after: []
risk: low
---

# Mini Task Management Application

## Description

Build a local-first Mini Task Management web application using Python, FastAPI, SQLite, HTML/CSS/JavaScript, and Pytest. Derived from the Requirement Analysis, Initiative PRD, and Architecture Spine, this initiative delivers the complete personal task lifecycle—creating, viewing, updating, completing, and deleting tasks alongside live pending and completed task counts—while exercising the full BMAD v7 delivery workflow without touching `todo.py` or `initiative-cli-todo`.

## Outcome

A local user can manage their tasks end-to-end in a browser backed by SQLite with live pending and completed counts, achieving 100% pass rate on the Pytest CRUD/persistence suite (`OKR-1`), zero count drift (`OKR-2`), and sub-100ms local API responses (`OKR-3`).

## Requirements

- **R1 (E01 / BR-1, BR-2, BR-6):** A user can start the FastAPI web app, create new pending tasks (required trimmed title, optional description), view all persisted tasks across server restarts and page reloads, and see live pending and completed task counts (`OKR-1`, `OKR-2`, `OKR-3`).
- **R2 (E02 / BR-3, BR-4, BR-5, BR-6):** A user can update an existing task's title and description, mark tasks as completed (or toggle back to pending), and permanently delete tasks after confirming in a confirmation dialog, with SQLite persistence and immediate synchronization of pending and completed task counts (`OKR-1`, `OKR-2`, `OKR-3`).

## Constraints

- **C1 (INV-1 / RULE-1):** Validated non-empty task title (trimmed 1..200 chars; optional description ≤ 1,000 chars); invalid writes return HTTP `422` without mutating SQLite.
- **C2 (INV-2):** Durable SQLite persistence—every acknowledged write commits to SQLite before returning a response and survives restarts.
- **C3 (INV-3 / RULE-3):** Exact count conservation—API and UI counts always reflect committed SQLite rows (`pending + completed == total`).
- **C4 (INV-4):** Parameterized `sqlite3` queries only and safe DOM text rendering (`textContent`, never `innerHTML`) for user input.
- **C5 (INV-5 / RULE-5):** Complete isolation from legacy CLI—`todo.py`, `todos.json`, and pre-existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`) remain untouched (acknowledging the accepted 5-line BMAD initiative metadata addition `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` in commit `a381436`).

## Done when

- **OKR-1 (Passable/Good):** 100% of create, view, update, complete, delete, validation (`422`), and missing-task (`404`) scenarios pass in Pytest (`tests/task_manager/`), JS UI tests (`npm test`), and browser walkthrough with zero console errors.
- **OKR-2 (Passable/Good):** Zero drift between displayed pending/completed counts and SQLite row counts across consecutive create, edit, toggle, delete, and page-reload actions.
- **OKR-3 (Passable/Good):** Local API endpoints respond in < 100 ms median (< 30 ms Good target) and the web UI renders interactively in < 1 s.
- **Legacy check:** `git diff` confirms zero modifications to `todo.py`, `todos.json`, and pre-existing files in `_bmad-output/initiative-cli-todo/` (acknowledging `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` added in `a381436`).

## Boundaries

- Non-goals: multi-user authentication, cloud deployment, external databases, frontend build toolchains (Webpack/Vite/React), subtasks, due dates, or notifications.
- Touch point: `.gitignore` — ignore local SQLite database files (`*.db`); owner: `epic-task-creation-and-listing`.
- Touch point: `.venv/` + `requirements.txt` — install FastAPI, Uvicorn, Pytest, HTTPX upon implementation approval; owner: `epic-task-creation-and-listing`.
- Must not change: `todo.py`, `todos.json`, existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`), and git `main` branch directly.
- Tracer path: `E01` delivers a working browser + FastAPI + SQLite vertical slice (create, view, live counts), then `E02` adds update, complete/toggle, and delete onto the same API, schema, and UI.

## References

- prd — _bmad-output/initiative-mini-task-manager/prd-mini-task-manager/prd-mini-task-manager.md, Epic map & OKRs
- requirements — _bmad-output/initiative-mini-task-manager/requirements-mini-task-manager/requirements-mini-task-manager.md, Business requirements & rules
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md, AD-1 through AD-7 & Stack
- architecture — _bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml, OpenAPI 3.1 REST endpoints
- plan — _bmad-output/initiative-mini-task-manager/development-plan.md, Build order & verification plan

## Notes

- Assumption: Local single-user app with no authentication (`A-1`); SQLite path defaults to `mini_task_manager.db` and is configurable via `TASK_MANAGER_DB_PATH` (`A-2`).
- Decision (2026-12-04): OQ-1 — two-way completion toggle (`pending` ↔ `completed`) approved by the Project Owner.
- Decision (2026-12-04): OQ-2 — changed from the proposed default: the UI shows a confirmation dialog before permanently deleting a task; the delete API stays unconfirmed.
- Decision (2026-12-04): OQ-3 — `task_manager/` (code) and `tests/task_manager/` (tests) approved; Pytest suite is created and executed; dependencies install into the project `.venv`.
- Assumption: The delete confirmation is the browser's native confirmation dialog naming the task (`A-4`).
- Decision (2026-12-04): Adopted PRD Epic Map verbatim into two vertical capability epics (`E01` and `E02`), folding FastAPI/SQLite/UI/Pytest setup into E01 Story 1.1 per BMAD Slicing Law.
