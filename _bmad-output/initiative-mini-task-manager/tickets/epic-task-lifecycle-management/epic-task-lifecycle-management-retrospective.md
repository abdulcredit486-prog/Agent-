---
epic: epic-task-lifecycle-management
date: 2026-12-04
verdict: accepted
criteria: declared
headless: false
---

# Retrospective: Task editing, completion, and deletion (Epic 2)

Spec: [epic file](epic-task-lifecycle-management.md). Plans: [2.1 update](tickets/story-update-task-details-plan.md), [2.2 toggle](tickets/story-toggle-task-completion-plan.md), [2.3 delete](tickets/story-delete-task-plan.md).

## Epic summary

| Ref | Ticket | Status at start of retro | Build commit | Plan baseline |
|---|---|---|---|---|
| 2.1 | Update existing task title and description | `built` | `fba731b` | `a381436` |
| 2.2 | Mark tasks as completed and toggle status | `built` | `a57def0` | `fba731b` |
| 2.3 | Delete tasks permanently with live count sync | `built` | `ba6c814` | `a57def0` |

- **Unfinished tickets (`pending_tickets`):** none. All three tickets were finished (`built`) and committed, so the machine verdict is not forced to rejected.
- **Tickets still at `built`:** all three. The moves to `done` made after this retro are listed under Action items.
- **Range:** `a381436..ba6c814`, the three plan baselines chained oldest first, each baseline on `HEAD`'s history. The last range ends at `HEAD` (inferred, not recorded). Output of `git_evidence.py`: 3 commits, no merges, 12 files. Code churn: `tests/task_manager/test_tasks_lifecycle.py` +740/-5, `task_manager/static/app.js` +415/-6, `task_manager/repository.py` +93/-3, `task_manager/routes.py` +68/-6, `task_manager/static/styles.css` +95, `task_manager/schemas.py` +26/-4.
- **Evidence inventory.**
  - *Read:* epic file, the three story files and plans (Code Map, Design Notes, Implementation Notes, Review Triage Log), `contract.yaml`, the architecture spine, `deferred-work.md`, `.memlog.md`, `development-plan.md`, `tickets.py status` for both epics, and the full diff of `task_manager/` and `tests/` for the range (53 kB).
  - *Missing:* no previous retrospective file (Epic 1 has none, see Previous-retro follow-through); no session logs were analysed (transcripts exist but were not mined, so process lessons below come from the plans, commits and `deferred-work.md` only); no run folders (`<type>-*/`) exist in the epic folder.
- **Going-in concerns:** the user asked for a full gate (review, retrospective, tracking, debt review) and named no ticket to weight; the cross-story boundaries were weighted as the skill asks.
- **Scope narrowings.** The code lenses (quick, blind-hunter, edge-case-hunter, verification-gap, intent-alignment) were launched directly from the `bmad-code-review` lens prompts instead of through `bmad-review`. The dependency-graph tools named in the aggregate views (`pydeps`, `madge`) are not installed; the module graph was derived by reading the imports (see Architecture delta).

## Behavior verification

Runtime behavior changed, so it was exercised end to end in a real browser (Chrome, through the IDE browser tool) against a throwaway database on a spare port. The server and database were removed afterwards.

| Step | Observed | Result |
|---|---|---|
| Fresh load | Empty state, counts 0/0/0 | Pass |
| Create "Pay rent", "Buy milk"; blank title | 2/2/0, newest first; inline error, nothing added | Pass |
| Title `<img src=x onerror=alert(1)>` | Shown as literal text, no `<img>` in the DOM, nothing executed; same text inside the delete dialog | Pass |
| Tick, reload, untick | Strikethrough and Completed badge, 2/1/1, kept after reload; back to 2/2/0 | Pass |
| Edit, Cancel, blank title, edit a completed task | Saved; original kept on Cancel; inline error and nothing saved; task stays completed | Pass |
| Delete: Cancel, then confirm | Dialog named the task; Cancel changed nothing (also after reload); confirm removed the row at once, counts updated, gone after reload | Pass |
| Delete another row while one is mid-edit | Edit form and typed text kept | Pass |
| Delete all | Empty state, 0/0/0, kept after reload | Pass |
| Latency (10 calls each, from the page) | `GET /api/tasks` median 3.2 ms (2.8-4.4); `PATCH .../complete` median 3.6 ms (3.2-4.8) | Pass (limit 100 ms) |
| Console | `console.error`/`warn` and `window.onerror` hooks active throughout: zero errors or warnings | Pass |

Also checked directly against the running app: ids `9223372036854775807` return 404 and `9223372036854775808` return 422 on GET, PATCH and DELETE (and 404 on `/complete` at the maximum); the generated OpenAPI schema for `TaskUpdate` carries no `default: null`. The full suite was run: **107 passed**. Not exercised: two browser tabs on the same task, a failing server in the browser (covered earlier by throwaway DOM-stub scripts only), and keyboard-only or screen-reader use.

## Findings

Every finding was re-checked against the code before it was routed. Sources are `file:line` at `HEAD` (`ba6c814`) unless stated.

### Spec-to-implementation reconciliation

| # | Finding | Source | Disposition |
|---|---|---|---|
| F1 | Requirements R1-R4 are met as built (checked in the table under Acceptance verdict). | epic file, stories, diff | Accept |
| F2 | The "legacy files unchanged" criterion is met in intent but not to the letter: `_bmad-output/initiative-cli-todo/initiative-cli-todo.md` (5 lines of initiative frontmatter) was **added** in `a381436`. `todo.py`, `todos.json` and `plan-cli-todo.md` are unchanged; no existing legacy file was modified. The new file is what the ticket tooling needs to treat the old initiative as an initiative. | `git diff cf3409f HEAD -- _bmad-output/initiative-cli-todo` | Accept as a deviation; propose rewording the criterion (action A6). It came from the user's own tooling commit, not from a story. |
| F3 | `contract.yaml` documents 404 but no 422 for `GET`, `DELETE` and `PATCH .../complete`; the app also returns 422 for invalid ids (and for bad `/complete` bodies) with ids bounded to `1..9223372036854775807`. The summary of `/complete` reads "mark completed or toggle"; the app sets an explicit target, with a missing body meaning completed. The generated OpenAPI lists 200/422 only for these routes and does not list 404. The contract is a subset of the behavior, not a conflict. | `contract.yaml` (routes at lines 60-100), `routes.py:34-87`, `/openapi.json` | Defer: reconcile the contract (A3). |
| F4 | `PATCH` with unchanged values does not rewrite `updated_at`, one reading of R1 ("updating `updated_at`"). It is recorded in the 2.1 and 2.2 plans and pinned by tests; the contract is silent. | `repository.py:96-101`; 2.1 plan | Accept; propose a decision record (D1). |
| F5 | `TaskCompleteRequest` rejects unknown keys (`extra="forbid"`) while `TaskUpdate` ignores them, so `{"title": "x", "comleted": true}` returns 200 and drops the typo. Decided in 2.1, noted in 2.2 and 2.3 triage. | `schemas.py:44-62` | Defer (A5); propose a decision record (D2). |
| F6 | The reviewer claim that the generated OpenAPI shows `"default": null` on `TaskUpdate` is **false**: `/openapi.json` shows no default. | `/openapi.json` fetched in the behavior check | Dropped. |

### Architecture delta

The module graph is unchanged by the epic and stays a clean one-way chain: `main` imports `routes`, `repository`, `database`; `routes` imports `repository` and `schemas`; `repository` imports `database` and `schemas`; no cycles, no new modules, no new dependencies, and all SQL still lives in `repository.py` (checked with `rg "DELETE FROM|UPDATE tasks|INSERT INTO|SELECT" task_manager`). The one structural addition is `TaskRepository.delete` and the `TaskCompleteRequest` schema. **Accept.**

### Duplication map

| # | Finding | Source | Disposition |
|---|---|---|---|
| F7 | The three row handlers (edit save, toggle, delete) each repeat the same shape: pending guard, request, 404 branch, failure branch, `loadTasks()`, focus fix-up. Three copies of the 404 branch exist (`app.js:137`, `:280`, `:489`); the banner text was unified into `NOT_FOUND_MESSAGE` in 2.3, the logic was not. | `app.js:91-152`, `:232-323`, `:421-498` | Defer (A4): extract one helper when the next UI change touches a handler. |
| F8 | The `SELECT id, title, ... completed_at` column list appears five times in `repository.py` (lines 46, 61, 81, 130, 152). | `repository.py` | Defer (A8), low. |
| F9 | Two near-identical test helpers: `_seed_completed` (`test_tasks_lifecycle.py:22`) and `_seed_completed_task` (`test_tasks_create_list.py:231`). | tests | Accept, low. |

### Size growth

| File | Lines now | Added by epic | Read as |
|---|---|---|---|
| `task_manager/static/app.js` | 641 | +415 | One IIFE-free file holding six concerns (create form, list, counts, edit, toggle, delete). `createTaskElement` is about 170 lines and `startEdit` about 160. Not yet a problem for a one-user app, but the next UI story will fight it. |
| `tests/task_manager/test_tasks_lifecycle.py` | 735 | +740 | Three stories in one file as the architecture spine laid out (AD-6). Still readable by test name. |
| `task_manager/repository.py` | 172 | +93 | Fine. |
| `task_manager/routes.py` | 87 | +68 | Fine. |

**Disposition:** accept for now; the recommended split of `app.js` is part of A4.

### Pattern divergence

Naming, status codes, error text and the `Path(ge=1, le=MAX_TASK_ID)` guard are consistent across routes; the three stories' handlers follow the 2.1 pattern; 2.3 introduced `isRowBusy`, `findRow` and `setRowControlsDisabled`, which 2.2's toggle handler does not use (see F10). **Accept**, except F10.

### Diff-scope review (code lenses)

Five lenses ran over the Epic 2 diff (quick; blind-hunter with a finding floor of 8; edge-case-hunter; verification-gap; intent-alignment). They reported about 35 items; after de-duplication and verification:

| # | Finding | Verification | Disposition |
|---|---|---|---|
| F10 | The 2.2 toggle handler works on nodes it captured when the row was built, while 2.3 added helpers that look the live row up by id. If a list reload rebuilds the row while a toggle is in flight, the handler re-enables the detached nodes, `item.replaceWith(row)` (`app.js:302`) does nothing, and only the following `loadTasks()` makes the live row usable again. If that reload fails, the row stays disabled until the next load. | Real, by reading `app.js:232-323` and `:71-89`; rare (needs a reload mid-request and then a failing reload); self-heals on the next list load. | Low. Defer (A4). |
| F11 | After a successful edit save the code focuses the new row's Edit button (`app.js:496`) and then `await loadTasks()` rebuilds the row, so keyboard focus drops to the page body. The 2.2 and 2.3 handlers restore focus after the reload; the 2.1 one does not. | Real by reading `app.js:494-497` and `renderTasks` (`:505-530`); not seen in the browser run (mouse use). | Low (keyboard users). Defer (A4). |
| F12 | After a 404 the code shows "The list has been refreshed" even when the following `loadTasks()` failed and replaced the counts with an en dash (`app.js:137, 280, 489`). | Real, rare (needs a 404 and then a failing reload). | Low. Defer (A4). |
| F13 | When another row's delete finishes while the user is typing in an open edit form, the page-body focus fallback sends focus to the create form's title input (`app.js:139-141`). Known and rejected as cosmetic in the 2.3 triage. | Real, cosmetic. | Accept (carried from 2.3). |
| F14 | A kept edit row keeps the task data from when editing started (`app.js:519`), so Cancel or a no-change Save compares and redraws stale data if the task changed in another tab meanwhile. | Real only with two tabs on one task; the app is single-user by assumption (A-1). | Accept; note under Open questions. |
| F15 | A stored description containing CR or CRLF (possible only through the API) is normalised to LF by the textarea, so a title-only save rewrites it (`app.js:375`, diff against the stored value). Titles with a newline behave the same. | By the HTML textarea rule; not run in the browser run. Treated as unverified-low. | Defer, low (A4). |
| F16 | No Escape-to-cancel in the edit form; inputs stay editable while a save is in flight; no live-region announcement for success; the checkbox label is the same for ticked and unticked. | True; enhancements, not defects against the epic. | Accept; list as UX debt. |
| F17 | No concurrency control (`If-Match` or `updated_at` precondition); two tabs are last-write-wins. | True; multi-user is a non-goal. | Accept. |
| F18 | SQLite lock timeout surfaces as a 500 (no `sqlite3.Error` handler). Already tracked under Story 1.1 in `deferred-work.md`. | Carried. | Defer (carried). |
| F19 | A load started before a mutation can briefly redraw the old data (`loadTasks` ordering). Tracked under Story 2.3 in `deferred-work.md`. | Carried. | Defer (carried). |
| F20 | The shared error banner is cleared by any later success (`clearError()` after a toggle, save or delete), which can hide a create-form error. Tracked under Story 1.2. | Carried. | Defer (carried). |
| F21 | Two reviewer claims did not hold: "`TaskUpdate` types are wrong in OpenAPI" (F6) and "an `update` can race with a delete between its UPDATE and its re-select" (both run inside one `BEGIN IMMEDIATE`, `repository.py:78-137`). | Checked. | Dropped. |

### Verification-gap lens

| # | Finding | Source | Disposition |
|---|---|---|---|
| F22 | **All UI behavior is checked only by source-text tests** (`test_static_edit_controls_are_wired`, `..._toggle_...`, `..._delete_...`). Removing the delete confirm guard, the checkbox rollback or the 404 branch would not fail any Pytest test. This is the largest standing debt and the same root cause as the open items from every story. This retro's browser run and the earlier throwaway DOM-stub scripts mitigate it once, but nothing in the repository re-runs them. | `tests/task_manager/test_tasks_lifecycle.py:250, 591, 724` | Defer (A2): needs a project decision on a JS test approach. |
| F23 | The id upper-bound edge (`9223372036854775807` returns 404, `...808` returns 422) is correct at runtime (checked) but no test pins it; a wrong constant would pass every current test. | `routes.py:14`; `rg 9223372036854775807 tests` finds nothing | Defer (A1), a small test addition. |
| F24 | One wiring assertion is redundant: `"saving" in js` (`test_tasks_lifecycle.py:264`) is implied by the line before. | Read | Defer, low. |
| F25 | The "Done when" items "under 100 ms median" and "zero console errors" had no artifact in the repository. They are now measured (see Behavior verification) but only in this retro, not by a repeatable check. | epic file `Done when` | Accept with note; covered by A2 if a browser test is ever added. |

## Previous-retro follow-through

Nothing to follow through on: no previous retrospective file exists. Epic 1 (`epic-task-creation-and-listing`) has no `epic-task-creation-and-listing-retrospective.md`; the "Epic 1 Review & Retrospective" gate in `development-plan.md` was never run. Epic 1 completion is verified below instead. This is "no file", not "no outstanding items".

## Action items

None of these is a blocker; they are proposed for the normal dev loop or for a decision. Nothing was applied to the application in this gate.

| ID | Item | Owner | Kind |
|---|---|---|---|
| A1 | Add the two id-boundary cases (`9223372036854775807` returns 404, `9223372036854775808` returns 422) to the existing id tests for GET, PATCH, `/complete` and DELETE; drop the redundant `"saving" in js` assertion. | Amelia (dev) | Remediation |
| A2 | Decide whether the project gets a JS test layer (for example jsdom under Node, or one browser test) for the confirm guard, rollbacks, 404 and in-flight behaviors. If not, say so and mark the three `test_static_*` tests as wiring checks only. | Project owner (user) | Decision |
| A3 | Reconcile `contract.yaml` with the as-built API: add 422 for the id and body validation, state that `/complete` sets an explicit target (default completed) and rejects unknown keys, and note the `updated_at` rule. | Winston (architect) via Sofia | Spec reconciliation |
| A4 | One UI hardening story: extract a shared row-action helper for edit, toggle and delete; make the toggle handler use `findRow`/`setRowControlsDisabled`; restore focus after an edit save; show "list has been refreshed" only when the reload worked; compare CR/LF-normalised text in the edit diff; consider splitting `app.js`. | Amelia (dev) | Remediation (covers F7, F10, F11, F12, F15) |
| A5 | Decide whether `TaskUpdate` should also reject unknown keys, so a typo cannot be silently dropped. | Project owner (user) | Decision |
| A6 | Reword the "legacy files unchanged" criterion to "existing legacy files unchanged" (or record `initiative-cli-todo.md` as an accepted addition). | Sofia (PO) | Spec reconciliation |
| A7 | `AGENTS.md` is still stale (it says "standard library only", and tells agents not to run a guessed test command although `pytest.ini` and `requirements.txt` exist). Not edited; needs the user's approval. | Project owner (user) | Decision |
| A8 | Put the repeated `SELECT` column list in `repository.py` behind one constant; fold the two `_seed_completed` helpers into `conftest.py`. | Amelia (dev) | Remediation, low |

**Process lessons**

- **P1, a story's tests pinned behavior the next story reverses.** Story 2.1 asserted that a `completed` key is ignored; Story 2.2 had to rewrite two 2.1 tests (`tests/task_manager/test_tasks_lifecycle.py`, 2.2 plan Implementation Notes). Prevent it by naming such "temporary" behavior in the earlier story's plan and ticket.
- **P2, the same class of bug was found three times.** Each story's review found a row-state or reload-ordering defect in the shared list code (the 2.2 in-flight guard and failure resync, the 2.3 stale-load race, and F10-F12 now). The shared helper (`isRowBusy`) only appeared in 2.3. Prevent it by building the shared row-action helper in the first story that adds a row action.
- **P3, the UI test strategy was never decided.** Every story logged the same open item (no JS runner) and verified by throwaway scripts in `/tmp` that are not in the repository. Prevent it by deciding the test approach for a UI epic at planning time (A2).
- **P4, commit boundaries blurred once.** Commit `a381436` ("add configuration and scripting support for BMad modules", labelled as Story 1.2's commit) also holds the 12,090-line `_bmad` tooling, `skills-lock.json` and the new `initiative-cli-todo.md`. It makes Story 1.2's range in `git_evidence.py` noisy and caused F2. Prevent it by committing tooling separately from story code. The earlier deferred warning about this ("Commit hygiene") was resolved by the user's own decision to commit the tooling.
- **P5, plan checkpoints were treated as approved by the story instruction in every story.** This is disclosed in each report but is a deviation from the build workflow's explicit Checkpoint 1; either accept it as the working agreement or turn the checkpoint back on.

## Decision records

Proposed, **not written** (writing needs the user's approval; a file would be `adr-<slug>.md` beside the code or under `docs/decisions/`). Candidates that pass the test (hard to reverse, surprising without context, a real trade-off, not already recorded in an ADR):

- **D1, a request that changes nothing does not rewrite `updated_at` or `completed_at`** (plans 2.1 and 2.2, commits `fba731b` and `a57def0`; the why is in the plans: repeated saves and repeated completes must be idempotent; the intent-alignment lens read this as a divergence from "updating `updated_at`").
- **D2, `/complete` rejects unknown keys while the main `PATCH` ignores them** (plan 2.2 triage log and `deferred-work.md`, commit `a57def0`; why: a typo must not default to "completed" on `/complete`, while the 2.1 behavior was kept for compatibility). Pairs with action A5.

Not proposed: the native `window.confirm` choice is already recorded in the architecture spine (AD-5 addendum, OQ-2); server-confirmed (not optimistic) row removal is easy to reverse.

## Acceptance verdict

**accepted-with-open-items** (criteria declared in the epic file). All three tickets are finished and committed, so nothing forces a rejection. The criteria are checked below.

| Criterion | Evidence | Met |
|---|---|---|
| R1 update title/description, 422 and 404, `updated_at` | Story 2.1 tests; browser step "Edit" (save, cancel, blank title) | Yes |
| R2 complete and toggle back, `completed` and `completed_at` persisted, visual state, counts | Story 2.2 tests; browser step "Tick, reload, untick" | Yes |
| R3 delete with 204/404, confirm dialog naming the task, cancel leaves everything, counts update | Story 2.3 tests; browser step "Delete: Cancel, then confirm" | Yes |
| R4 Pytest covers update, toggle, delete, 404/422, count conservation across lifecycles | 78 lifecycle tests including `test_full_lifecycle_keeps_counts_exact`; 107 tests pass | Yes |
| Endpoints match `contract.yaml` and pass all Epic 2 tests | Every contract operation exists and behaves as listed; the contract lacks some 422 entries (F3) | Yes, with a documentation gap |
| Counts exact after every create, edit, toggle, delete and reload | API tests with `pending + completed == total`; browser run, every step | Yes |
| Median mutation latency under 100 ms, zero console errors | 3.2 ms and 3.6 ms medians; zero console errors | Yes |
| `todo.py` and `_bmad-output/initiative-cli-todo/` unchanged | `todo.py`, `todos.json`, `plan-cli-todo.md` unchanged; one file added by `a381436` (F2) | Yes in intent, not to the letter |

**Open items that keep this from plain "accepted":** F22 (no automated UI tests), F3 and F2 (spec wording), and the low UI findings F10-F12 and F15. No blocking finding stands unresolved.

**Epic 1 completion** (checked here because its own gate never ran; criteria from [the Epic 1 file](../epic-task-creation-and-listing/epic-task-creation-and-listing.md)): R1-R4 are met (create and list with 201/422, newest first and empty state, server-derived counts after every creation, 29 tests in `test_tasks_create_list.py`; Stories 1.1 and 1.2 both in the tree, 1.1 `done`, 1.2 `built`); counts and reload verified in the browser run; the latency and console criteria are met by the same measurement; the legacy criterion has the same F2 technicality. Epic 1 is **accepted-with-open-items** on the same evidence, with its own open items already in `deferred-work.md` (stale-load race, shared banner, lock handling, lifespan dependency).

## Open questions

- Is a JS test layer wanted (A2)? It changes the largest debt item and the project's stated tool list.
- Should `TaskUpdate` reject unknown keys (A5)? It would turn a silent no-op into a 422.
- Should the two decision records (D1, D2) be written?
- Should "existing legacy files unchanged" replace the current wording (A6)?
- Is multi-tab editing in scope later? It would change F14 and F17 from accepted to defects.

## Project Closure Addendum (2026-12-04)

Following the Epic 2 gate, all open action items (**A1–A8**), proposed decision records (**D1, D2**), and justified carried-forward deferred items were resolved and verified before final closure:

| Item | Resolution | Verification |
| --- | --- | --- |
| **A1** | Added `9223372036854775807` (`404`) and `9223372036854775808` (`422`) boundary tests across `GET`, `PATCH`, `PATCH /complete`, `DELETE`; removed redundant `"saving" in js` assertion. | `tests/task_manager/test_tasks_lifecycle.py` |
| **A2** | Introduced zero-dependency Node 22 UI test suite (`package.json`, `tests/task_manager/js/dom_harness.mjs`, `tests/task_manager/js/app_ui.test.mjs`). Recorded in `docs/decisions/adr-lightweight-js-test-harness.md`. | `npm test` — 12 passed |
| **A3** | Reconciled `contract.yaml`, added `ErrorResponse` + `404` OpenAPI metadata in `task_manager/routes.py`, and pinned schema/route parity with `test_openapi_matches_contract_yaml`. | `tests/task_manager/test_api_contract_and_resilience.py` |
| **A4 & UI debt** | Extracted `handleNotFoundTask` & `handleFailedRowMutation`; switched `toggleTaskCompletion` to live `findRow`/`setRowControlsDisabled`; fixed post-save `.task-edit-btn` focus; separated `#form-error` and `#list-error` (`preserveError` on resync); invalidated pre-mutation loads (`minValidLoadId`); handled create-201 + reload-failure; normalized CR/LF edit diffs; added Escape-to-cancel & `#status-announcement`; kept `kept.task` synced & focus preserved in `renderTasks`. | `npm test` (12 passed) + real browser run |
| **A5 & D2** | Enforced `ConfigDict(extra="forbid")` on `TaskUpdate` (`task_manager/schemas.py`) for PATCH API consistency. Recorded in `docs/decisions/adr-strict-patch-payloads.md`. | `test_patch_rejects_unknown_keys_with_422` |
| **D1** | Recorded no-op timestamp preservation in `docs/decisions/adr-no-op-updates-preserve-timestamps.md`. | `test_identical_values_leave_updated_at_unchanged` |
| **A6** | Reworded legacy-file criteria across initiative, epics, PRD, architecture spine, and development plan to specify `todo.py`, `todos.json`, and pre-existing files in `_bmad-output/initiative-cli-todo/`, acknowledging `initiative-cli-todo.md` added in `a381436`. | `git diff --stat -- todo.py todos.json _bmad-output/initiative-cli-todo/` empty |
| **A7** | Minimally refreshed `AGENTS.md` inside `<!-- bmad:context -->` markers preserving all prior policy rules. | `AGENTS.md` reviewed |
| **A8** | Extracted `_TASK_COLUMNS` in `task_manager/repository.py` and unified `seed_completed_task` into `tests/task_manager/helpers.py`. | Pytest full pass |
| **SQLite lock & lifespan** | Added `DB_CONNECT_TIMEOUT_SECONDS = 10.0`, `sqlite3.Error` handler (`503` on busy/locked), and lazy thread-safe one-time `_ensure_initialized()` in `TaskRepository`. | `tests/task_manager/test_api_contract_and_resilience.py` |
| **Reviewed, intentionally kept** | Relative default DB path (`mini_task_manager.db`, overridable via `TASK_MANAGER_DB_PATH`) and 1-second timestamp precision (`YYYY-MM-DDTHH:MM:SSZ`) remain intentional per architecture spine and test contracts. Single-user no-multi-tab scope (`A-1`) remains accepted. | Documented in `deferred-work.md` |

**Closure Verification Summary:**
- **Pytest suite:** 118 passed (`test_tasks_create_list.py`, `test_tasks_lifecycle.py`, `test_api_contract_and_resilience.py`).
- **JS UI suite (`npm test`):** 12 passed (`tests/task_manager/js/app_ui.test.mjs`).
- **Real browser run (Chrome / IDE browser against `uvicorn`):** Verified empty state, blank validation error, task creation, literal HTML rendering (`<b>`/`<script>` inert), completion toggle & untick, inline edit validation/save/post-save focus/Escape-cancel, deleting one row while editing another, delete all to empty state, reload persistence, median latencies (`4.25 ms` GET, `5.15 ms` PATCH), and zero console/network errors.
- **Revised epic acceptance verdict:** **accepted** (both Epic 1 and Epic 2 criteria met with zero remaining action items or unresolved verification gaps; intentionally preserved architectural boundaries recorded in `deferred-work.md`).
