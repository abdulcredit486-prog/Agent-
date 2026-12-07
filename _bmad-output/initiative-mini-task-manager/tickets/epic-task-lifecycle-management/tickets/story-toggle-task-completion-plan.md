---
title: 'Toggle task completion (pending and completed)'
type: feature
ticket: 2
created: '2026-12-04'
status: done
baseline_revision: 'fba731b6cf6a404bc8839fdbc4df0872f998b2e4'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick, blind-hunter, edge-case-hunter, verification-gap, intent-alignment]
review_loop_iteration: 0
context:
  - /home/abdulmasood/Developement-Agent/developer-agent/AGENTS.md
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/arch-spine-mini-task-manager.md
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/arch-spine-mini-task-manager/contract.yaml
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/tickets/epic-task-lifecycle-management/tickets/story-toggle-task-completion.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Tasks can be created, listed and edited, but never marked done. The counts always show everything as pending, and `PATCH` ignores the `completed` field.

**Approach:** Extend `TaskUpdate` with `completed` and add `PATCH /api/tasks/{task_id}/complete` (body optional, default completed), both going through the one `TaskRepository.update`. Completing sets `completed_at`; returning to pending clears it; repeating the current state changes nothing. Add a completion checkbox to each task row; after a successful toggle the row is replaced from the response and the list and counts are re-fetched from the server. Success signal: toggling a task in the UI moves the counts (Pending 2 / Completed 0 becomes Pending 1 / Completed 1), shows strikethrough, and survives a reload, with title, description and `created_at` untouched.

## Boundaries & Constraints

**Always:**
- `completed` must be a real JSON boolean; strings, numbers and `null` are 422.
- Completing sets `completed = 1` and `completed_at` to the current UTC time (same `%Y-%m-%dT%H:%M:%SZ` format); returning to pending sets `completed = 0` and `completed_at = NULL`.
- A request that changes nothing (same completion state, same title and description) does no write: `updated_at` and `completed_at` stay as stored.
- A real change sets `updated_at`. Title and description edits (Story 2.1) leave `completed` and `completed_at` alone.
- All SQL parameterized with `?`. UI text via `textContent`; the toggle is a native checkbox with an accessible label naming the task.
- Counts come from `GET /api/tasks` after every toggle (AD-3); the client does no counting.
- Validation order, 404 and 422 behaviour as in Story 2.1 (`task_id` limited to `1..9223372036854775807`; body validated before lookup).

**Never:**
- Delete controls or `DELETE` (Story 2.3).
- Changes to `POST /api/tasks`, the `GET /api/tasks` shape, count logic, `todo.py`, `AGENTS.md`, `_bmad-output/initiative-cli-todo/`.
- New dependencies, build tooling, or a JS test runner.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Complete, no body | Pending task; `PATCH /api/tasks/1/complete` with no body | 200; `completed: true`, `completed_at` ISO-8601 UTC; title, description, `created_at`, `id` unchanged; counts pending -1, completed +1 | No error |
| Complete, explicit | `/complete` with `{"completed": true}` or `{}` | Same as above | No error |
| Back to pending | Completed task; `/complete` with `{"completed": false}` | 200; `completed: false`, `completed_at: null`; counts reversed | No error |
| Via main PATCH | `PATCH /api/tasks/1` with `{"completed": true}` then `{"completed": false}` | Same results as the `/complete` route | No error |
| Idempotent | Completed task, complete again; pending task, `{"completed": false}` | 200; row unchanged; `completed_at` and `updated_at` not rewritten | No error |
| Combined | `PATCH /api/tasks/1` with `{"title": "New", "completed": true}` | 200; both applied in one write | No error |
| Edit keeps state | Edit title of a completed task | `completed` and `completed_at` preserved | No error |
| Bad completed value | `"yes"`, `"true"`, `1`, `0`, `null`, `[]` as `completed` | Task unchanged | 422 |
| Bad body | `/complete` body that is not a JSON object | Task unchanged | 422 |
| Empty PATCH | `PATCH /api/tasks/1` with `{}` or `{"completed": null}` | Task unchanged | 422 |
| Unknown id | `/complete` or PATCH on 999 with valid body | Nothing changes, counts unchanged | 404 |
| Invalid id | `0`, `-1`, `abc`, `99999999999999999999` on either route | Nothing changes | 422 |
| Count conservation | Complete and uncomplete among several tasks | `pending + completed == total == len(tasks)`; `id DESC` order and other tasks unchanged | No error |
| Persistence | Complete a task, then a fresh app instance on the same database | `completed: true` and the same `completed_at` | No error |
| UI toggle | Click the checkbox on a pending row | One request; row shows completed styling (checked, strikethrough, "Completed" badge); counts update; kept after reload | Failure: checkbox reverts and a banner explains; 404: row removed and banner |
| UI in flight | Click twice quickly | Control disabled while pending; one request | No error |

</frozen-after-approval>

## Code Map

- `task_manager/schemas.py` -- `TaskUpdate` (title, description default `None`; at-least-one validator via `model_fields_set`; `completed` currently ignored as an unknown key); add `completed: StrictBool` the same way and add it to the at-least-one check; add `TaskCompleteRequest(completed: StrictBool = True)`
- `task_manager/repository.py` -- `TaskRepository.update(task_id, title, description)`: `BEGIN IMMEDIATE`, read row, return `None` if missing, return stored row when nothing differs, else parameterized `UPDATE`, re-read; extend with `completed` and `completed_at`
- `task_manager/routes.py` -- `GET` and `PATCH /{task_id}` with `Path(ge=1, le=MAX_TASK_ID)`; `HTTPException(404, "Task not found")`; add `PATCH /{task_id}/complete`
- `task_manager/static/app.js` -- `createTaskElement` (header, status badge, `.task-actions`, Edit button), `startEdit`/`cancelEdit`/`activeEdit`, `loadTasks` (guarded), `renderCounts`, `showError`/`clearError`; the Story 2.1 Save path replaces the row from the PATCH response then calls `loadTasks()` -- reuse that pattern
- `task_manager/static/styles.css` -- `.task-item.completed` and `.task-item.completed .task-title` (strikethrough) and `.task-status-completed` already exist; add checkbox styling only
- `tests/task_manager/test_tasks_lifecycle.py` -- Story 2.1 tests, with helpers for seeding and timestamps; `test_invalid_payload_returns_422_and_leaves_task_unchanged` includes `{"completed": true}` alone and `test_completed_key_is_ignored_alongside_valid_field` asserts the old ignore behaviour; both encode the pre-2.2 behaviour and must change
- `tests/task_manager/test_tasks_create_list.py`, `conftest.py` -- do not edit

## Tasks & Acceptance

**Execution:**
- [x] `task_manager/schemas.py` -- add `completed: StrictBool = Field(default=None)` to `TaskUpdate` (explicit `null` fails); include `completed` in the at-least-one validator; add `TaskCompleteRequest` -- AD-4
- [x] `task_manager/repository.py` -- extend `update(task_id, title=None, description=None, completed=None)`: merge with the stored row; no write when nothing differs; when `completed` changes set `completed` and `completed_at` (now, or `NULL`) with `updated_at`; title/description-only edits leave `completed` and `completed_at` alone; keep one transaction and `?` params -- AD-2, INV-2, INV-3
- [x] `task_manager/routes.py` -- `PATCH /{task_id}` passes `payload.completed` through; add `PATCH /{task_id}/complete` taking an optional `TaskCompleteRequest` body (absent body means completed true) and calling `repo.update(task_id, completed=...)`; same 404 and id limits -- AD-4
- [x] `task_manager/static/app.js` -- a native checkbox per row (`.task-toggle`) with `aria-label` naming the task; change sends `PATCH /api/tasks/{id}/complete` with `{completed: checked}`; disable the checkbox and the row's Edit button while pending; on success replace the row from the response, then `await loadTasks()`; on failure revert the checkbox and `showError`; on 404 remove the row, `loadTasks()` and show the banner; no request when the control is disabled -- AD-3, AD-5, INV-3, INV-4
- [x] `task_manager/static/styles.css` -- checkbox size, spacing and focus style; reuse existing variables -- AD-5
- [x] `tests/task_manager/test_tasks_lifecycle.py` -- tests for every matrix row (seed completed rows with `task_manager.database.connect` where useful); update the two Story 2.1 tests that encode the old `completed` behaviour so they assert the new one (`{"completed": true}` alone is now valid, bad `completed` values are 422, `{}` and `{"completed": null}` stay 422); add static wiring checks for the toggle -- AD-7, R4

**Acceptance Criteria:**
- Given a pending task, when it is completed through either route, then `completed` is true with a `completed_at` and the counts shift by one.
- Given a completed task, when it is set back to pending, then `completed` is false, `completed_at` is null and the counts shift back.
- Given a repeat of the current state, when the request is made, then nothing is rewritten.
- Given the browser, when the user ticks the checkbox, then the row, the counts and a reload all agree.

## Implementation Notes

Files changed: `task_manager/schemas.py`, `repository.py`, `routes.py`, `static/app.js`, `static/styles.css`, `tests/task_manager/test_tasks_lifecycle.py`; plus a one-line comment in `tests/task_manager/test_tasks_create_list.py`.

Two Story 2.1 tests encoded the old behaviour (`completed` ignored) and were changed as the plan said: `{"completed": true}` alone is now valid, and the "completed key is ignored" test became a combined title-plus-completed test.

Decisions: a completion change sets `updated_at` to the same instant as `completed_at`; un-completing sets `updated_at` and clears `completed_at`. The UI uses the `/complete` route. An empty body with a JSON content type is treated as no body (completes the task).

## Plan Change Log

## Review Triage Log

Lenses: quick, blind-hunter, edge-case-hunter, verification-gap, intent-alignment. One review pass, no loopback. Patches were applied by re-engaging the implementation subagent; 94 tests pass afterwards.

**Patched (medium)**
- `TaskCompleteRequest` ignored unknown keys, so a typo such as `{"comleted": false}` fell back to the default `completed=True` and completed the task. Now `extra="forbid"` gives 422; `{}` and no body still complete.
- The in-flight guard lived on one DOM node, so a reload (for example creating a task) during a toggle rebuilt the row with an enabled checkbox and Edit button and a second PATCH was possible. Now a module-level `pendingToggles` set survives re-renders; rebuilt rows render disabled.
- After a failed toggle (non-404 error or network failure) the list and counts were not re-fetched. The checkbox now reverts and `loadTasks()` resyncs (AD-3).

**Patched (low, trivial)**
- The checkbox `aria-label` changed with state ("Mark task as pending: X" while checked), so screen readers read two opposite things. Now one fixed label, `Mark complete: <title>`.
- The static wiring test had assertions that matched code from Story 2.1; replaced with toggle-specific ones.
- A stale comment in `test_tasks_create_list.py` ("no completion endpoint exists until Story 2.2") reworded; comment only.

**Rejected**
- "Lost updates, no `BEGIN IMMEDIATE`": false, `update` already runs under `BEGIN IMMEDIATE`.
- "Checkbox reachable during edit mode": false, the edit form replaces the row's children, so the checkbox is not shown.
- "Inconsistent row (`completed=1`, `completed_at` NULL) never repaired": not reachable through the API, which always sets both together.
- Redundant row replace plus full reload: intended (row updates at once, server confirms list and counts, AD-3).
- Two routes with overlapping meaning: both are in the contract and the story; they share one repository method.
- Banner order on 404, stale fallback row on an unparseable body, duplicated focus-restore logic, 18px target size, weak `updated_at` assertions: low and cosmetic, fixes would add complexity.
- Unknown keys on `TaskUpdate` still ignored: decided in Story 2.1, unchanged.

**Deferred** (see `deferred-work.md`)
- No JS test runner; toggle behaviour rests on the throwaway DOM-stub check and manual browser checks.

**Extra evidence:** throwaway Node DOM-stub scripts in `/tmp` (not in the repo) ran the real `app.js` against a fake server. Toggle: 16 checks (request and URL, counts, styling, fixed label, reload, untick, in-flight single request including a reload mid-flight, 404, 500 resync, network error). Edit (Story 2.1): 15 checks. Counts (Story 1.2): 11 checks. All pass. They use a stub, not a real browser. The implementer also reported a live-browser pass before the review patches (toggle, counts, reload, edit of a completed task, 404, network error).

## Design Notes

One code path: both routes call `TaskRepository.update`, so completion rules live in one place.

```python
# repository.update (shape for the completed part)
if completed is not None and completed != bool(row["completed"]):
    new_completed = 1 if completed else 0
    new_completed_at = _utc_now() if completed else None
# no change at all -> return the stored row without writing
```

`completed_at` is only rewritten when the state actually flips, so a repeated complete keeps the original time.

## Verification

**Commands:**
- `.venv/bin/python -m pytest tests/task_manager -q` -- expected: all tests pass, including Stories 1.1, 1.2 and 2.1
- `git diff --stat -- todo.py AGENTS.md` -- expected: empty

**Manual checks (if no CLI):**
- Run `TASK_MANAGER_DB_PATH=/tmp/mtm-manual.db .venv/bin/uvicorn task_manager.main:app`: create two tasks (Pending 2, Completed 0), tick one: strikethrough and Pending 1 / Completed 1; reload keeps both; untick returns to Pending 2; edit a completed task and it stays completed. Stop the server afterwards.
