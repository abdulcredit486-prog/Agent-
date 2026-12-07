# ADR-002: Reject Unknown Fields Across All PATCH Payloads (D2 & A5)

## Context

During Story 2.1 (`story-update-task-details-plan.md`, commit `fba731b`), `TaskUpdate` allowed extra JSON keys to be silently ignored by Pydantic's default `extra="ignore"` setting. In Story 2.2 (`story-toggle-task-completion-plan.md`, commit `a57def0`), `TaskCompleteRequest` set `ConfigDict(extra="forbid")` because its `completed` field defaults to `true`, so a misspelled key like `{"comleted": false}` would otherwise have silently marked the task completed. At the Epic 2 retrospective, D2/A5 flagged the resulting inconsistency between `PATCH /api/tasks/{id}/complete` (strict) and `PATCH /api/tasks/{id}` (lenient).

## Decision

Both `TaskUpdate` and `TaskCompleteRequest` (`task_manager/schemas.py`) enforce `ConfigDict(extra="forbid")`, rejecting any unknown field on `PATCH /api/tasks/{id}` and `PATCH /api/tasks/{id}/complete` with HTTP `422 Unprocessable Entity` and zero database changes. `TaskCreate` (`POST /api/tasks`) keeps default handling for backward compatibility with Story 1.1 (`65d301e`).

## Options considered

- **Keep `TaskUpdate` lenient (`extra="ignore"`):** Rejected at project closure (A5 resolution) because sending `{"title": "Valid", "comleted": true}` silently dropped the completion typo and returned `200 OK`, masking client bugs.
- **Make `TaskCreate` strict too:** Rejected because Story 1.1 triage explicitly accepted default Pydantic handling for `POST /api/tasks` and no API ambiguity exists there (`title` is required).

## Consequences

Any client typo or unmodeled property sent to `PATCH /api/tasks/{id}` now fails loudly with `422` instead of being silently dropped. Callers adding new updatable fields in future initiatives must update `TaskUpdate` and `contract.yaml` (`additionalProperties: false`) first.
