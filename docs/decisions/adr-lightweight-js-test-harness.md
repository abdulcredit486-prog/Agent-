# ADR-003: Lightweight Zero-Dependency Node.js UI Test Harness (A2)

## Context

Stories 1.2 through 2.3 and the Epic 2 retrospective (`epic-task-lifecycle-management-retrospective.md`, finding F22 / action A2) noted that frontend behaviors in `task_manager/static/app.js`—the delete `window.confirm` guard, checkbox rollbacks, 404 recovery, in-flight row locking, stale-load ordering, and focus preservation—were verified only by Pytest source-text wiring assertions (`test_static_*_wired`), manual browser checks, and throwaway `/tmp` scripts not tracked in the repository.

## Decision

Introduce a lightweight JavaScript UI test suite under `tests/task_manager/js/` (`dom_harness.mjs` and `app_ui.test.mjs`), invoked via `npm test` (`package.json`: `node --test tests/task_manager/js/*.test.mjs`), using Node.js 22's built-in `node:test`, `node:assert/strict`, and `node:vm` modules against the real `task_manager/static/app.js` and element IDs verified directly against `task_manager/static/index.html`.

## Options considered

- **Install `jsdom` / Playwright via npm:** Rejected to avoid `node_modules/` bloat, lockfile churn, external package supply-chain surface, and build tooling for a small vanilla static frontend (AD-5).
- **Keep only Pytest static text checks + manual browser runs:** Rejected because source-text assertions cannot catch behavioral regressions (e.g., inverted `if (!confirmed)` guards or stale-fetch races).

## Consequences

Running `npm test` verifies real JS DOM and async fetch state transitions offline in ~300 ms with zero `node_modules` dependencies, complementing Pytest (`tests/task_manager/*.py`) and browser checks. Because `dom_harness.mjs` is a scoped DOM shim rather than a real browser layout engine, CSS visual layout, native browser confirm dialogs, and live HTTP server wiring still rely on periodic real-browser validation.
