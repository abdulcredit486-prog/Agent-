# Deferred work: initiative-mini-task-manager

All action items and technical findings from Stories 1.1–2.3 and the Epic 2 completion gate have been inspected against the codebase at project closure (2026-12-04). Every justified improvement is implemented and verified; intentionally preserved architectural constraints and non-goals are separated below.

## From Story 1.1 review (2026-12-04)

### Resolved
- [x] **AC4 browser verification.** Done manually by the user on 2026-12-04 and repeated in Epic 2 gate & final closure browser verification.
- [x] **Commit hygiene.** Resolved 2026-12-04 in `a381436`; `.cursor/`, `.agents/`, `.venv/`, and `*.db` remain gitignored.
- [x] **Stale list response race.** Implemented sequence + mutation-invalidation guard (`minValidLoadId` + `invalidatePendingLoads()`) in `task_manager/static/app.js`; covered by `tests/task_manager/js/app_ui.test.mjs`.
- [x] **Create succeeded but reload failed.** `handleFormSubmit` parses the 201 task body and prepends it to `#task-list` when `loadTasks()` fails, showing `"Task saved, but unable to refresh the task list and counts. Please refresh the page."` with `–` counts; covered by JS UI test.
- [x] **SQLite lock handling.** Added explicit `DB_CONNECT_TIMEOUT_SECONDS = 10.0` in `task_manager/database.py` and app-level `sqlite3.Error` exception handler in `task_manager/main.py` (`503` on locked/busy database, `500` without internal leakage otherwise); verified in `tests/task_manager/test_api_contract_and_resilience.py`.
- [x] **Lifespan dependency.** Added thread-safe lazy one-time `_ensure_initialized()` in `TaskRepository` (`task_manager/repository.py`), marked initialized during normal `lifespan` (`task_manager/main.py`) while still keeping `create_app()` side-effect free before requests/lifespan; verified by `test_app_works_without_lifespan_context_manager`.
- [x] **`AGENTS.md` is stale.** Updated inside `<!-- bmad:context -->` markers at project closure (A7) to accurately reflect `todo.py`, `task_manager/`, `tests/task_manager/`, `docs/decisions/`, `package.json`, `pytest.ini`, and `requirements.txt`.

### Reviewed — intentionally preserved
- [ ] **Default DB path is relative.** `resolve_db_path()` intentionally defaults to relative `Path("mini_task_manager.db")` per `arch-spine-mini-task-manager.md` Consistency Conventions and is pinned by `test_blank_env_var_falls_back_to_default_path`. Set `TASK_MANAGER_DB_PATH` (or run from repo root) when an explicit location is required. **Accepted design behavior (no code change justified).**

## From Story 1.2 review (2026-01 / 2026-12-04)

- [x] **Real browser check for Story 1.2.** Resolved 2026-12-04; repeated in Epic 2 gate and final closure browser runs.
- [x] **No JS test runner.** Resolved by introducing `package.json` (`npm test` via Node 22 built-in `node:test`) and `tests/task_manager/js/{dom_harness.mjs,app_ui.test.mjs}` (12 tests); recorded in `docs/decisions/adr-lightweight-js-test-harness.md`.
- [x] **Shared error banner.** Split `#form-error` (create form validation / POST errors) from `#list-error` (list loading, 404, toggle, and delete errors); normal successful `loadTasks()` clears `#list-error`, while error-resync calls pass `{ preserveError: true }`; covered by JS UI tests.

## From Story 2.1 review (2026-12-04)

- [x] **Story 2.2 must extend `TaskUpdate`.** Resolved 2026-12-04 (`a57def0`).
- [x] **Real browser check for Story 2.1.** Resolved 2026-12-04; repeated in final closure browser run.
- [x] **Edit-flow JS has no automated test.** Resolved via `tests/task_manager/js/app_ui.test.mjs` (covers partial PATCH, Cancel, Escape cancel, CR/LF normalization, focus restoration, 422, 404, in-flight lock, and reload preservation).

### Reviewed — intentionally preserved
- [ ] **Same-second `updated_at`.** Timestamps intentionally use 1-second ISO-8601 UTC format (`YYYY-MM-DDTHH:MM:SSZ`) per `arch-spine-mini-task-manager.md` and `ISO_UTC_PATTERN` in both Pytest files. **Accepted format constraint (no code change justified).**

## From Story 2.2 review (2026-12-04)

- [x] **Real browser re-check for Story 2.2.** Resolved 2026-12-04; repeated in final closure browser run.
- [x] **Toggle JS has no automated test.** Resolved via `tests/task_manager/js/app_ui.test.mjs` (covers toggle, in-flight lock across re-render, rollback on failure, 404, and focus).
- [x] **Unknown keys on `PATCH /api/tasks/{id}` are ignored.** Resolved via `ConfigDict(extra="forbid")` on `TaskUpdate` (`task_manager/schemas.py`), `contract.yaml` (`additionalProperties: false`), `test_patch_rejects_unknown_keys_with_422`, and `docs/decisions/adr-strict-patch-payloads.md`.
- [x] **Story 2.3 shares the row.** Resolved 2026-12-04 (`ba6c814`).

## From Story 2.3 review (2026-12-04)

- [x] **Real browser check for Story 2.3.** Resolved 2026-12-04; repeated in final closure browser run.
- [x] **Delete UI has no automated test.** Resolved via `tests/task_manager/js/app_ui.test.mjs` (covers `window.confirm` naming the task, cancel sending no DELETE, confirm, 404, failure resync, in-flight lock, and empty state on last delete).
- [x] **Stale list load can briefly redraw a deleted row.** Resolved via `invalidatePendingLoads()` / `minValidLoadId` in `task_manager/static/app.js`; covered by JS UI test.
- [x] **Minor UX gaps on delete.** Resolved: `deleteTask` never pulls focus away from an open `activeEdit`, sets `emptyState.hidden = taskList.children.length > 0` right after row removal (covering failed follow-up reloads), and adds `#status-announcement` (`aria-live="polite"`, `.sr-only`) announcing `"Task deleted."` (as well as `"Task updated."`, `"Task marked completed."`, `"Task marked pending."`).

## From the Epic 2 gate (2026-12-04)

Source: [epic-task-lifecycle-management-retrospective.md](tickets/epic-task-lifecycle-management/epic-task-lifecycle-management-retrospective.md). All A1–A8 items and decision records D1–D2 were resolved during final project closure:

- [x] **A1: id-boundary tests.** Added `9223372036854775807` (`404`) and `9223372036854775808` (`422`) to GET, PATCH, `/complete`, and DELETE tests in `tests/task_manager/test_tasks_lifecycle.py`; dropped redundant `assert "saving" in js`.
- [x] **A2: decide on a JS test layer.** Decided and implemented: Node 22 built-in `node:test` + zero-dependency DOM harness (`package.json`, `tests/task_manager/js/`), documented in `docs/decisions/adr-lightweight-js-test-harness.md`.
- [x] **A3: reconcile `contract.yaml`.** Updated `contract.yaml` (added `422`s, `maximum: 9223372036854775807`, `additionalProperties: false` on `TaskUpdate` and `TaskCompleteRequest`, `ErrorResponse`, explicit `/complete` semantics, idempotent timestamp rule), added `responses=NOT_FOUND_RESPONSE` in `task_manager/routes.py`, and pinned parity with `test_openapi_matches_contract_yaml`.
- [x] **A4: UI hardening.** Extracted `handleNotFoundTask` and `handleFailedRowMutation` shared helpers; switched `toggleTaskCompletion` to live `findRow(task.id)` / `setRowControlsDisabled(..., isRowBusy(task.id))`; restored `.task-edit-btn` focus *after* `loadTasks()` on save; checked `loadTasks()` boolean result for accurate 404 refresh messaging; normalized CR/LF in `startEdit` diff; added `Escape`-to-cancel and input disabling while saving; preserved focus inside `kept.item` across `renderTasks()`.
- [x] **A5: decide whether `TaskUpdate` rejects unknown keys.** Decided to enforce `ConfigDict(extra="forbid")` on `TaskUpdate` for PATCH consistency; implemented, tested, and recorded in `docs/decisions/adr-strict-patch-payloads.md`.
- [x] **A6: reword the legacy criterion.** Reworded legacy-file criteria across initiative, epics, PRD, architecture spine, and development plan to specify `todo.py`, `todos.json`, and pre-existing files in `_bmad-output/initiative-cli-todo/` (`plan-cli-todo.md`), acknowledging `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` added in `a381436`.
- [x] **A7: `AGENTS.md` is stale.** Updated `AGENTS.md` minimally inside `<!-- bmad:context -->` markers preserving all original policy rules.
- [x] **A8: low maintenance.** Extracted `_TASK_COLUMNS` constant in `task_manager/repository.py` and unified `seed_completed_task` into `tests/task_manager/helpers.py`.
- [x] **Decision records D1 and D2.** Written under `docs/decisions/`: `adr-no-op-updates-preserve-timestamps.md` (D1) and `adr-strict-patch-payloads.md` (D2 + A5), alongside `adr-lightweight-js-test-harness.md` (A2).

## Accepted limitations & intentional non-goals (open by design)

- [ ] **No concurrency control / multi-tab support (A-1).** Single local user workspace; no `If-Match` / ETag / WebSocket cross-tab sync (F14/F17 accepted). Note `renderTasks` syncs `kept.task` when a reload runs while editing, reducing stale-data risk.
- [ ] **Default DB path relative (`mini_task_manager.db`) and 1-second timestamp precision (`YYYY-MM-DDTHH:MM:SSZ`).** Reviewed at closure and retained intentionally per architecture spine (`AD-1`, Consistency Conventions) and existing test contracts.
- [ ] **Manual/browser-only CSS & native dialog visual verification.** `npm test` uses a zero-dependency Node DOM harness (`dom_harness.mjs`) that validates HTML IDs and JS behavior; visual CSS layout and native `window.confirm` rendering remain verified via real browser walkthroughs rather than headless Playwright/Chromium CI.
