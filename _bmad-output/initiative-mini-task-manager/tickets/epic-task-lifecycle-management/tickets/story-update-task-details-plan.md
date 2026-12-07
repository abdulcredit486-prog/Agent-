---
title: 'Update an existing task title and description'
type: feature
ticket: 1
created: '2026-12-04'
status: done
baseline_revision: 'a381436b9ab8c2f11e97b6e306ce66b9f05fc0e9'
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
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/tickets/epic-task-lifecycle-management/tickets/story-update-task-details.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Tasks can be created and listed but not corrected afterwards. There is no endpoint or UI to change a task's title or description.

**Approach:** Add `GET /api/tasks/{task_id}` and `PATCH /api/tasks/{task_id}` (title and/or description) on the existing router, repository and schema patterns, plus inline Edit / Save / Cancel controls in the task list. Success signal: editing a task in the UI and reloading shows the new text, counts and list order are unchanged, and bad input or an unknown id gives a clear 422 or 404.

## Boundaries & Constraints

**Always:**
- Same validation as create: title trimmed, 1..200 characters; description max 1000; NUL and lone surrogates rejected (reuse `TrimmedTitle` and `TaskDescription`).
- All SQL parameterized with `?`; no SQL built from request data. UI text set only via `textContent` or input `.value`.
- Update only `title`, `description` and `updated_at`; `id`, `completed`, `created_at` and `completed_at` never change.
- A PATCH body must contain at least one of `title` or `description`; an explicit `null` is invalid.
- Missing id returns 404 `{"detail": "Task not found"}`; `task_id` below 1 or non-integer returns 422.
- After Save the UI re-fetches `GET /api/tasks` (AD-3) so list and counts come from the server.

**Never:**
- Completion toggle or the `completed` field (Story 2.2) and delete (Story 2.3). A `completed` key in a PATCH body is ignored and does not count as a field to update.
- Changes to `POST /api/tasks`, `GET /api/tasks` shape, counts logic, `todo.py`, `AGENTS.md`, or `_bmad-output/initiative-cli-todo/`.
- New dependencies, build tooling, or a JS test runner.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Full update | Task 1 exists; PATCH `{title, description}` valid | 200; new title and description; `id`, `completed`, `created_at` unchanged; `updated_at` changed; GET by id and list show new values | No error |
| Title only | PATCH `{"title": "New"}` | 200; description preserved | No error |
| Description only | PATCH `{"description": "New"}` | 200; title preserved | No error |
| Clear description | PATCH `{"description": ""}` | 200; description is `""` | No error |
| Trim title | PATCH `{"title": "  Padded  "}` | 200; title `Padded` | No error |
| Boundaries | Title of 200 chars; description of 1000 chars | 200; stored in full | No error |
| Blank title | PATCH `{"title": "   "}` or `""` | Task unchanged | 422 |
| Oversized | Title of 201 chars or description of 1001 chars | Task unchanged | 422 |
| Empty or null payload | `{}`, `{"title": null}`, `{"description": null}`, `{"completed": true}` only | Task unchanged | 422 |
| Unstorable text | NUL character or lone surrogate in title or description | Task unchanged | 422 |
| Unknown id | PATCH or GET `/api/tasks/999`, valid payload | No change | 404 |
| Invalid id | `/api/tasks/0`, `/-1`, `/abc` | No change | 422 |
| Unknown id, bad payload | PATCH `/api/tasks/999` with `{"title": " "}` | No change | 422 (body is validated first) |
| Lifecycle intact | Edit a pending and a completed task | `completed` and `completed_at` preserved; counts and `id DESC` order unchanged; other tasks untouched | No error |
| Persistence | Update, then a fresh app instance on the same database | Updated values returned | No error |
| Hostile text | Title `'); DROP TABLE tasks;--` or `<script>alert(1)</script>` | Stored verbatim; table intact | No error |
| UI Save | Edit, change text, Save | PATCH sent; list and counts re-fetched; text shown via `textContent`; kept after reload | 422 shows an inline message and stays in edit mode; 404 shows a message and refreshes the list |
| UI Cancel | Edit, change text, Cancel | Original values restored; no request sent | No error |

</frozen-after-approval>

## Code Map

- `task_manager/schemas.py` -- reuse `TrimmedTitle`, `TaskDescription`, `TaskResponse`; add `TaskUpdate` (optional title and description, at least one required via `model_fields_set`)
- `task_manager/repository.py` -- `TaskRepository` pattern: per-call `connect`, `closing`, `with conn`, `?` params, `_row_to_task`, `_utc_now`; add `get` and `update`
- `task_manager/routes.py` -- add GET and PATCH on `/{task_id}` using `Depends(get_repository)`; sync handlers
- `task_manager/main.py` -- custom `RequestValidationError` handler already returns `{"detail": [{loc,msg,type}]}`; 404 uses `HTTPException`
- `task_manager/static/app.js` -- `createTaskElement`, `renderTasks`, `loadTasks` (guarded), `showError`; UI validation helpers `codePointLength`, `TITLE_MESSAGE`, `DESCRIPTION_MESSAGE`; add edit mode
- `task_manager/static/styles.css` -- `.task-item`, `.error-banner`, `.btn-primary`, `.form-field`; add a secondary button and edit-form styles
- `tests/task_manager/conftest.py` -- `db_path` and `client` fixtures; reuse
- `tests/task_manager/test_tasks_create_list.py` -- Story 1.1/1.2 tests; do not edit

## Tasks & Acceptance

**Execution:**
- [x] `task_manager/schemas.py` -- add `TaskUpdate`: optional `title: TrimmedTitle`, `description: TaskDescription`, defaults `None` (explicit `null` fails validation); model validator raises when neither field is in `model_fields_set` -- AD-4, INV-1
- [x] `task_manager/repository.py` -- `get(task_id) -> TaskResponse | None`; `update(task_id, title, description) -> TaskResponse | None`: one transaction (`BEGIN IMMEDIATE`), read the row, return `None` if missing, write merged `title`, `description`, `updated_at` with a fully parameterized `UPDATE ... WHERE id = ?`, return the fresh row -- AD-2, INV-2, INV-4
- [x] `task_manager/routes.py` -- `GET /{task_id}` and `PATCH /{task_id}` with `task_id: int = Path(ge=1)`; `HTTPException(404, "Task not found")` when the repository returns `None` -- AD-4
- [x] `task_manager/static/app.js` -- per-task Edit button (in a `.task-actions` container for later stories); edit mode swaps title and description for an input and a textarea with Save and Cancel; Save validates like create, sends PATCH, then `loadTasks()`; 422 and 404 show an inline `role="alert"` message; Cancel re-renders the row from the stored task with no request; one row in edit mode at a time -- AD-3, AD-5, INV-4
- [x] `task_manager/static/styles.css` -- secondary button, task actions, inline edit form and inline error styles; same variables as the rest of the file -- AD-5
- [x] `tests/task_manager/test_tasks_lifecycle.py` -- one or more tests per matrix row using the `client` and `db_path` fixtures; seed rows with `task_manager.database.connect` when a specific `created_at` or completed state is needed; static wiring checks for the Edit, Save and Cancel controls -- AD-7, R4

**Acceptance Criteria:**
- Given an existing task, when a client sends a valid PATCH, then the response and later GETs show the new values and the counts are unchanged.
- Given invalid payloads or ids, when PATCH or GET is called, then the status is 422 or 404 as in the matrix and the stored task is unchanged.
- Given the browser, when a user edits and saves, then the change shows without a reload and after one; Cancel changes nothing.

## Implementation Notes

Files changed: `task_manager/schemas.py`, `repository.py`, `routes.py`, `static/app.js`, `static/styles.css`, and the new `tests/task_manager/test_tasks_lifecycle.py`. No change to create, list or counts code.

Decisions made while building: PATCH sends only changed fields; a Save with no change acts as Cancel; `task_id` is limited to `1..9223372036854775807`; a no-op update leaves `updated_at` alone; the row is replaced from the PATCH response before the list refresh so a refresh failure never reads as a save failure.

## Plan Change Log

## Review Triage Log

Lenses: quick, blind-hunter, edge-case-hunter, verification-gap, intent-alignment. One review pass, no loopback. Patches were applied by re-engaging the implementation subagent; 60 tests pass afterwards.

**Patched (medium)**
- Task ids above SQLite's 64-bit range returned 500 on GET and PATCH (reproduced). Now `Path(ge=1, le=9223372036854775807)` gives 422; test added.
- Clicking Edit on another row during an in-flight Save replaced the saving row, so a 422 or network error went to a detached node and the new edit was lost. Edit is now ignored while a save is pending (`activeEdit.saving`).
- After a successful PATCH the row stayed in edit mode if the list refresh failed. The row is now replaced from the PATCH response first, then the list is refreshed; a refresh problem is no longer reported as a save failure.
- A 404 left the edit form in place if the refresh failed. The row is now removed first.
- An unsaved edit was discarded by any reload (for example creating a task). `renderTasks` now keeps the edit row.

**Patched (low, trivial)**
- A no-op update bumped `updated_at`; the repository now skips the write and the UI sends no request when nothing changed.
- UI sent both fields every time; it now sends only changed fields.
- Every Edit button had the same accessible name; added `aria-label="Edit task: <title>"`. Focus returns to the row's Edit button after Cancel and Save.
- Static wiring test overstated what it checks; comment and assertions corrected.

**Rejected**
- `updated_at` unchanged when edited within the same second: one-second timestamp resolution is shared with create and the contract; fixing it would change the timestamp format. Tests backdate rows to prove the change.
- `TaskUpdate` typing shows `default: null` in OpenAPI: runtime behaviour matches the plan; an `Optional` type would let an explicit null through.
- 422 message for `loc` body or path in the edit form: unreachable from the UI, which always sends at least one field and a valid id.
- Three SELECTs and an unreachable `RuntimeError` branch in `update`: harmless duplication, same pattern as create.
- No Escape-to-cancel, no `maxlength` on edit inputs: nice to have, not in the story.
- "No GET-only test", "no PATCH on completed task test": false, both are covered (`test_full_update_...`, `test_edit_keeps_lifecycle_counts_and_order`).

**Deferred** (see `deferred-work.md`)
- `{"completed": true}` is ignored alongside a valid field; Story 2.2 must extend `TaskUpdate`.
- SQLite lock timeout on `BEGIN IMMEDIATE` (existing deferred item).
- No JS test runner; edit-flow behaviour rests on the throwaway DOM-stub check and the manual browser check.

**Extra evidence:** a throwaway Node DOM-stub script in `/tmp` (not in the repo) ran the real `app.js` against a fake server: 15 checks passed (changed-field-only PATCH, Cancel, no-change Save, blank title, server 422 on description, 404, reload while editing, in-flight save, refresh failure after save). It is a stub, not a real browser.

## Design Notes

Row-level edit state lives in the DOM only (`activeEdit`). As built after review, `renderTasks` keeps the edited row's DOM node when its task is still in the list, so a reload triggered elsewhere (for example creating a task) no longer discards unsaved text. The original plan accepted that loss; review found it cheap to avoid, so this note replaces it (see the Review Triage Log).

```python
# repository.update (shape)
with closing(connect(self.db_path)) as conn, conn:
    conn.execute("BEGIN IMMEDIATE")
    row = conn.execute("SELECT ... WHERE id = ?", (task_id,)).fetchone()
    if row is None:
        return None
    conn.execute(
        "UPDATE tasks SET title = ?, description = ?, updated_at = ? WHERE id = ?",
        (new_title, new_description, _utc_now(), task_id),
    )
```

## Verification

**Commands:**
- `.venv/bin/python -m pytest tests/task_manager -q` -- expected: all tests pass, including Story 1.1 and 1.2
- `git diff --stat -- todo.py AGENTS.md` -- expected: empty

**Manual checks (if no CLI):**
- Run `TASK_MANAGER_DB_PATH=/tmp/mtm-manual.db .venv/bin/uvicorn task_manager.main:app`: Edit a task, change both fields, Save: text updates and counts stay; reload keeps it; Cancel restores; a blank title shows an inline message; an over-long title is blocked. Stop the server afterwards.
