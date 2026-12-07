# ADR-001: No-Op PATCH Requests Preserve Stored Timestamps (D1)

## Context

In `story-update-task-details-plan.md` (commit `fba731b`) and `story-toggle-task-completion-plan.md` (commit `a57def0`), Epic 2 requirement R1 specified updating `updated_at` on `PATCH /api/tasks/{id}`, while clients can submit identical field values on repeated `Save` clicks or idempotent completion calls (`PATCH /api/tasks/{id}/complete` with `{"completed": true}` on an already-completed task).

## Decision

When a `PATCH /api/tasks/{id}` or `PATCH /api/tasks/{id}/complete` request produces the exact same `title`, `description`, and `completed` state already persisted in SQLite, `TaskRepository.update` (`task_manager/repository.py`) skips the SQL `UPDATE` and returns the stored row unchanged without modifying `updated_at` or `completed_at`.

## Options considered

- **Always rewrite `updated_at` on every `PATCH`:** Rejected because repeated or idempotent calls (e.g., re-posting `{"completed": true}`) would fabricate spurious modification timestamps and perform unnecessary writes.
- **Return HTTP `304` or `409` on no-op updates:** Rejected because `contract.yaml` defines `200 OK` with the `TaskResponse` body for all successful `PATCH` calls.

## Consequences

Callers cannot use `updated_at` as a "last touched by read-only PATCH" heartbeat, and tests that verify `updated_at` advancement must send at least one changed value against a prior timestamp. Both `contract.yaml` and `tests/task_manager/test_tasks_lifecycle.py` pin this behavior.
