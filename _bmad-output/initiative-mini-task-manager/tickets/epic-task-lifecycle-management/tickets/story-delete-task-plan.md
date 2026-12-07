---
title: 'Delete tasks permanently with confirmation'
type: feature
ticket: 3
created: '2026-12-04'
status: done
baseline_revision: 'a57def0f0869d6e05670b3cd262b8fb9586726f0'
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
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/tickets/epic-task-lifecycle-management/tickets/story-delete-task.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Tasks can be created, listed, edited and completed, but never removed. The finished MVP lifecycle needs permanent delete, with a confirmation first, and the counts must stay exact.

**Approach:** Add `TaskRepository.delete` and `DELETE /api/tasks/{task_id}` (204, or 404). Add a Delete button to each task row. It asks with `window.confirm`, naming the task, and sends nothing when cancelled. After a successful delete the row is removed and the list and counts are re-fetched from the server. Success signal: with Pending 1 / Completed 1, deleting the pending task after confirming gives Pending 0 / Completed 1, and a reload keeps it gone.

## Boundaries & Constraints

**Always:**
- Same id limits as the other routes: `Path(ge=1, le=9223372036854775807)`; invalid ids are 422, unknown ids are 404 with `detail: "Task not found"`.
- 204 has an empty body. The delete is one parameterized `DELETE ... WHERE id = ?`, committed before the response. The API itself asks for no confirmation; confirmation is UI-only.
- Delete works for pending and completed tasks. Deleting changes no other row; ids are never reused (the table uses `AUTOINCREMENT`).
- UI: the dialog is `window.confirm`, its text names the task, and it is plain text. No `DELETE` request is sent unless the user confirms. User text goes in only through `textContent`, `setAttribute` or `confirm` text, never `innerHTML`.
- Counts come from `GET /api/tasks` after every delete (AD-3); the client does no counting.
- While a delete is in flight for a task, its Delete button, Edit button and checkbox are disabled, and stay disabled if the list is re-rendered meanwhile. While a toggle is in flight for a task, its Delete button is disabled as well.
- A failed delete (non-404 error or network failure) never removes the row: show a banner, re-enable the controls, and re-fetch the list.

**Never:**
- Soft delete, undo, trash, bulk delete, or any new endpoint besides `DELETE /api/tasks/{task_id}`.
- Changes to the schema, `POST`, `GET`, `PATCH` behaviour, count logic, `todo.py`, `AGENTS.md`, `todos.json`, `_bmad-output/initiative-cli-todo/`.
- New dependencies, build tooling, a JS test runner, or a custom modal (use `window.confirm`).
- Edits to `tests/task_manager/test_tasks_create_list.py` or `conftest.py`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Delete pending | Pending task 1 and completed task 2; `DELETE /api/tasks/1` | 204, empty body; `GET /api/tasks/1` is 404; list holds only task 2; counts 0 / 1 / 1 | No error |
| Delete completed | Only completed task 2; `DELETE /api/tasks/2` | 204; `tasks: []`, counts all 0 | No error |
| Unknown id | `DELETE /api/tasks/999` | Nothing changes, counts unchanged | 404 |
| Repeat delete | Delete task 1 twice | First 204, second 404 | 404 |
| Invalid id | `0`, `-1`, `abc`, `99999999999999999999` | Nothing deleted | 422 |
| Others untouched | Several tasks, delete one | Other rows keep every field; `id DESC` order kept; `pending + completed == total == len(tasks)` | No error |
| No id reuse | Delete the newest task, then create one | New task gets a higher id than the deleted one | No error |
| Persistence | Delete, then a fresh app instance on the same DB | Task still gone, counts the same | No error |
| Lifecycle | create, edit, complete, uncomplete, delete | Counts exact at every step | No error |
| UI cancel | Click Delete, then cancel the dialog | Dialog names the task; no request sent; row and counts unchanged; kept after reload | No error |
| UI confirm | Click Delete, then confirm | One `DELETE`; row gone at once; counts re-fetched and correct; last task shows the empty state; gone after reload | No error |
| UI 404 | Server answers 404 | Row removed, list refreshed, banner says the task no longer exists | Banner |
| UI failure | 500 or network error | Row stays; banner; controls enabled again; list re-fetched | Banner |
| UI in flight | Delete confirmed, then another click or a list reload | One request; the row's Delete, Edit and checkbox stay disabled, also after a reload | No error |
| Toggle in flight | Checkbox request pending | That row's Delete is disabled until it settles | No error |
| Other row editing | Row A in edit mode, delete row B | Row B removed; row A stays in edit mode with its text | No error |

</frozen-after-approval>

## Code Map

- `task_manager/repository.py` -- `TaskRepository`: per-call `closing(connect())`, `with conn`, `?` params; add `delete(task_id) -> bool` using `DELETE FROM tasks WHERE id = ?` and `cursor.rowcount > 0`
- `task_manager/routes.py` -- `Path(ge=1, le=MAX_TASK_ID)`, `HTTPException(404, "Task not found")`; add `DELETE /{task_id}` with `status_code=204` that returns `Response(status_code=204)` (import `Response`)
- `task_manager/static/app.js` -- `pendingToggles` (module-level Set) and `createTaskElement` (`.task-actions` holds the Edit button; the toggle handler disables and re-enables the Edit button); add `pendingDeletes` Set, a Delete button, `findRow(id)` via `.task-item[data-task-id]`; toggle handler must also disable and re-enable the Delete button; rows built while `pendingDeletes` has the id render checkbox, Edit and Delete disabled. Reuse `loadTasks`, `showError`, `clearError` and the 404 banner text "That task no longer exists. The list has been refreshed."
- `task_manager/static/styles.css` -- `.btn-secondary` (lines about 222-250), `.task-actions`, variables `--danger-bg`, `--danger-border`, `--danger-text`; add `.task-delete-btn` danger styling with a focus-visible outline only
- `tests/task_manager/test_tasks_lifecycle.py` -- helpers `_create`, `_seed_completed`, `client` and `db_path` fixtures; add delete tests at the end; `test_static_toggle_controls_are_wired` is the pattern for the wiring test
- `tests/task_manager/test_tasks_create_list.py`, `conftest.py` -- do not edit

## Tasks & Acceptance

**Execution:**
- [x] `task_manager/repository.py` -- add `delete(task_id)` returning whether a row was removed -- AD-2, INV-2
- [x] `task_manager/routes.py` -- add `DELETE /{task_id}`: 204 empty body, 404 when missing -- AD-4
- [x] `task_manager/static/app.js` -- Delete button with `aria-label` `Delete task: <title>`; click runs `window.confirm` (text names the task, states it is permanent); cancel returns without a request; confirm adds the id to `pendingDeletes`, disables the row's controls, sends `DELETE`; 204 removes the row, `clearError`, `await loadTasks()`, and moves focus to the title input when focus was lost; 404 removes the row, `await loadTasks()`, shows the banner; other failure keeps the row, shows "Could not delete task. Please try again." or the network equivalent, then `await loadTasks()`; `finally` clears the pending id and re-enables the controls -- AD-3, AD-5, INV-4
- [x] `task_manager/static/styles.css` -- danger button style using the existing variables -- AD-5
- [x] `tests/task_manager/test_tasks_lifecycle.py` -- a test for every API-side matrix row (seed completed rows with the existing helper); a wiring test that checks the `DELETE` call, `window.confirm`, that the `confirm` call appears before the `fetch`, `pendingDeletes`, the `Delete task:` label and the CSS rule, with a comment that it checks wiring only -- AD-7, R4

**Acceptance Criteria:**
- Given a pending or completed task, when `DELETE /api/tasks/{id}` is sent, then it returns 204, the task is gone from SQLite and the counts shift by one.
- Given an unknown or invalid id, when deleting, then the response is 404 or 422 and nothing changes.
- Given the browser, when the user clicks Delete and cancels, then nothing is sent and nothing changes.
- Given the browser, when the user clicks Delete and confirms, then the row disappears, the counts update, and a reload agrees.
- Given an API failure, when deleting from the browser, then the row stays and the user sees a message.

## Implementation Notes

Files changed: `task_manager/repository.py` (`delete`), `routes.py` (`DELETE /{task_id}`, 204), `static/app.js`, `static/styles.css`, `tests/task_manager/test_tasks_lifecycle.py`. No other test file was edited, and no schema change was needed.

Decisions: the Delete button sits next to Edit in `.task-actions`. `isRowBusy(id)` (toggle or delete in flight) is the one check `createTaskElement` uses to disable a row's checkbox, Edit and Delete. A confirmed delete removes the row only after the server answers 204 or 404 (never optimistically), then re-fetches the list and counts (AD-3). Focus goes to the title input when it would otherwise fall to the page body. The checkpoint was treated as approved by the user's explicit story instruction.

## Plan Change Log

## Review Triage Log

Lenses: quick, blind-hunter (N = min(floor(sqrt(12.9)+1), 10) = 4; 8 findings), edge-case-hunter (5), verification-gap (1 gap), intent-alignment (descriptive), quick (2). One pass, no loopback. The one patch went back to the same implementer; 107 tests pass afterwards.

**Patched (low, trivial)**
- The Story 2.1 edit-save 404 branch still used the banner text as a literal while toggle and delete used `NOT_FOUND_MESSAGE` (quick, verification-gap): it now uses the constant, so all three banners share one source.

**Deferred**
- The delete UI (confirm gate, cancel, 404, failure, in-flight locking) has no automated test, only source-text checks (verification-gap, intent-alignment; high if the confirm guard were inverted, which no test would catch). Fixing it needs a JS test runner, which the plan's Never list excludes. Tracked in `deferred-work.md`. Covered meanwhile by a 28-check throwaway Node DOM-stub script (not in the repo).
- SQLite lock timeout gives a 500 (edge-case-hunter): pre-existing, already listed under Story 1.1 in `deferred-work.md`.

**Rejected**
- "Row in edit mode can be deleted or lost on another row's delete" (blind-hunter): false. The edit form replaces the row's children, so there is no Delete button, and `renderTasks` keeps the edited row. Checked by the stub script ("Other row editing").
- "The failure banner may be wiped by `loadTasks`" (blind-hunter): false. `loadTasks` never clears the banner on success. Checked by the stub script ("500: banner shown").
- "CSS variables may not exist" (blind-hunter): false. `--danger-bg`, `--danger-border`, `--danger-text` are defined at `styles.css` lines 10-12.
- "Id-reuse test may not match the schema" (blind-hunter): false. The table is `INTEGER PRIMARY KEY AUTOINCREMENT`, so ids are never reused.
- "A concurrent delete between `update`'s UPDATE and re-select gives a 500" (edge-case-hunter): false. Both run inside the same `BEGIN IMMEDIATE` transaction, so no delete can interleave.
- A slow list load started before the delete can briefly redraw the deleted row (quick, edge-case-hunter): real but transient; the post-delete load corrects it within milliseconds and a click on the stale row recovers through the 404 path. It is the same load-ordering behaviour as every earlier mutation, and a fix needs new guard state.
- Focus goes to the title input, not the row being edited, when another row is mid-edit (edge-case-hunter), no live-region announcement of a delete (blind-hunter), a failed reload after a successful delete leaves the empty state hidden behind an error banner (edge-case-hunter), no OpenAPI `responses` entries for 404 and 422 (blind-hunter), a long or stale title in the dialog text (blind-hunter): low or cosmetic, rare, and the fixes add branches or surface.
- Intent-alignment found no divergence in behaviour: the dialog is the native `window.confirm` as the story assumes (A-4), and "immediately" means as soon as the server confirms, which the requirement to leave the row on failure needs. It restates the same testing gap as the deferred item above.

**Extra evidence:** four throwaway Node DOM-stub scripts in `/tmp` (not in the repo) ran the real `app.js` against a fake server. Delete: 28 checks (button label, dialog names the task, cancel sends nothing, confirm sends one DELETE and updates row and counts, reload, last task shows the empty state, focus, 404, 500, network error, full outage, in-flight lock including a reload mid-flight, toggle in flight, another row in edit mode, hostile title as text). Toggle (16), edit (15) and counts (11) from earlier stories pass unchanged. They use a stub, not a real browser.

## Design Notes

The repository returns a bool so the route stays thin. `rowcount` is reliable for a single-statement `DELETE`.

```python
@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_task(task_id: int = Path(ge=1, le=MAX_TASK_ID), repo=Depends(get_repository)) -> Response:
    if not repo.delete(task_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
```

`window.confirm` blocks the page, but fetches that were already in flight settle afterwards, so after the dialog returns find the row by `data-task-id` rather than trusting the old node.

The per-row "in flight" sets (`pendingToggles`, `pendingDeletes`) are checked in `createTaskElement`; keep that check in one small helper rather than repeating the expression.

## Verification

**Commands:**
- `.venv/bin/python -m pytest tests/task_manager -q` -- expected: all tests pass, including Stories 1.1 to 2.2
- `git diff --stat -- todo.py AGENTS.md` -- expected: empty

**Manual checks (if no CLI):**
- Run `TASK_MANAGER_DB_PATH=/tmp/mtm-manual.db .venv/bin/uvicorn task_manager.main:app`: create two tasks, tick one, click Delete on the pending one and cancel (nothing changes), click Delete and confirm (row gone, counts update, reload agrees), delete the last task (empty state, all counts 0). Stop the server afterwards.
