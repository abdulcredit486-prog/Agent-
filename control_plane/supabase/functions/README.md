# Control Plane Edge Functions (Phase 3)

Deployed to the linked Supabase project. All functions require an `Authorization: Bearer <jwt|service_role>` header. They use the **service role** inside the function to write `control_plane.*` and audit rows.

| Function | Method | Body highlights |
|---|---|---|
| `register-laptop` | POST | `user_id`, `hostname`, optional `label`, `role`, `agent_handle` |
| `claim-task` | POST | `task_id`, `claimed_by` |
| `complete-task` | POST | `task_id`, optional `request_approval`, `actor_user_id` |
| `request-approval` | POST | `task_id` and/or `assignment_id`, optional `requested_by` |
| `decide-approval` | POST | `approval_id`, `status` (`approved`\|`rejected`\|`held`), optional `advance_next_stage` (default false), `next_role` — **PO/admin human JWT only**; never auto-approves |
| `upsert-health` | POST | `subject_type`, `subject_id`, `status`, optional `detail` |
| `team-snapshot` | GET/POST | none |
| `crew-sync-bridge` | POST | optional `key` / `crew_task_id` / `limit` — mirror AI-Crew-Sync `public.tasks` |
| `publish-assignment` | POST | `title`, `role`, optional `description`, `created_by` — creates assignment **and** open Crew-Sync task |
| `spa-router` | GET/POST | returns Admin SPA Storage URL |

Base URL: `https://itqygswtsjuncikmykty.supabase.co/functions/v1/<name>`

Functions read/write via `public.cp_*` views (backed by `control_plane.*`).

## Deploy

```bash
SUPABASE_YES=1 supabase functions deploy --workdir control_plane \
  --project-ref itqygswtsjuncikmykty \
  register-laptop claim-task complete-task request-approval \
  decide-approval upsert-health team-snapshot crew-sync-bridge \
  publish-assignment spa-router
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by the Edge runtime.
