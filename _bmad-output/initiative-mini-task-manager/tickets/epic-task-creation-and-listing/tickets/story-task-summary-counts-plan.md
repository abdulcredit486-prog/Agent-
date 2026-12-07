---
title: 'Display live pending, completed and total task counts'
type: feature
ticket: 2
created: '2026-12-04'
status: done
baseline_revision: '65d301eb59bd62e22aeeeaf5aee00ec922f93f88'
route: oneshot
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
  - /home/abdulmasood/Developement-Agent/developer-agent/_bmad-output/initiative-mini-task-manager/tickets/epic-task-creation-and-listing/tickets/story-task-summary-counts.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `GET /api/tasks` already returns server-derived `counts` (Story 1.1), but the web page never shows them, and only the empty-database count is asserted by tests.

**Approach:** Add a summary bar to the page showing Total, Pending and Completed. It reads `counts` from each `GET /api/tasks` response (AD-3, no client-side arithmetic), so it updates after a create without a reload and shows zeros on an empty list. Add tests for count calculation, conservation and the API/UI wiring. Success signal: the bar shows `Pending: 2`, `Completed: 0`, `Total: 2` after two creates, the same after reload, and unchanged after a blank-title submit.

</frozen-after-approval>

## Implementation Notes

Oneshot: the backend, schema and contract already deliver `counts` and stay unchanged. Story 2.x (toggle, delete) will reuse this bar and are out of scope.

Estimate was about 80 lines; actual is about 150 (HTML bar, CSS, JS, plus tests), mostly tests and CSS. Still low risk, no backend change.

Files changed: `task_manager/static/index.html`, `task_manager/static/styles.css`, `task_manager/static/app.js`, `tests/task_manager/test_tasks_create_list.py`.

Decisions: the bar shows Total as well as Pending and Completed (user request). Each value is written with `textContent` from `counts` in the `GET /api/tasks` response, with no client arithmetic. A load failure or a malformed value shows an en dash instead of a fake zero. The stale-response guard from the Story 1.1 deferred list was folded in because it protects count accuracy after create.

The Problem line above says only the empty count was asserted. In fact `test_list_counts_reflect_created_tasks` (Story 1.1) already covered counts after creates; the new tests add mixed states, failed creates, restarts and conservation. The frozen text is left as written.

## Plan Change Log

## Review Triage Log

Lenses: quick, blind-hunter, edge-case-hunter, verification-gap, intent-alignment. One review pass; patches applied; 29 tests pass afterwards.

**Patched (medium)**
- Stale-response guard covered only the success path: a stale failed load could show an error beside fresh data, and an older success was dropped when the newer load failed. Now a load applies only if newer than the last applied one, and a failure is reported only when no newer load has been applied.
- Missing or malformed `counts` rendered as `0` (or kept old numbers). Now shown as an en dash.
- A failed initial or post-create load left the bar at `0 / 0 / 0`, which reads as an empty list. A failure now sets the bar to an en dash.
- The wiring test was weak (vacuous label check, whitespace-sensitive regex, file-wide `innerHTML` grep). It now checks `<dt>` labels, each element fed by the matching server field (catches a Pending/Completed swap), and element lookups.

**Patched (low, trivial)**
- Narrow-viewport CSS rule for the three-column bar.
- Test seeding helper uses `task_manager.database.connect` instead of a raw `sqlite3.connect`.

**Rejected**
- `aria-live` on the whole `<dl>` is noisy for screen readers: cosmetic, no broken behavior.
- `.summary-total` has no CSS rule: intentional styling hook. Theme variables used by the other rules exist in `:root`.
- Label and value are separate elements, not literal "Pending: 2": both are displayed.
- Two new tests overlap with existing empty and post-create tests: harmless, they add the conservation check.
- Hard-coded `0` before the first response: AC3 requires the bar to read zero on open.

**Deferred** (see `deferred-work.md`)
- No JS test runner in the repo, so the rendered behavior and the stale guard are not under automated test.
- Create succeeds but the reload fails leaves the form cleared (Story 1.1 item, now shows an en dash for counts).

**Extra evidence:** a throwaway Node DOM-stub script (kept in `/tmp`, not in the repo) ran the real `app.js` against a fake server. It confirmed zeros on empty, live update after two creates, same counts after reload, unchanged bar and no POST on a blank title, stale older response ignored, and an en dash on failure or malformed counts. It is a stub, not a real browser.

## Verification

**Commands:**
- `.venv/bin/python -m pytest tests/task_manager -q` -- expected: all tests pass
- `git diff --stat -- todo.py AGENTS.md` -- expected: empty

**Manual checks (if no CLI):**
- Run `TASK_MANAGER_DB_PATH=/tmp/mtm-manual.db .venv/bin/uvicorn task_manager.main:app`, open `/`: the bar shows 0 / 0 / 0; create two tasks, it shows Pending 2, Completed 0, Total 2 with no reload; submit a blank title, the error shows and the bar is unchanged; reload keeps the values. Stop the server afterwards.
