# AI-Crew-Sync ↔ Control Plane bridge (Phase 5)

Same Supabase project hosts:

- `public.tasks` — AI-Crew-Sync MCP task bus
- `control_plane.tasks` — dashboard / approvals workflow

## Components

| Piece | Role |
|---|---|
| Edge Function `crew-sync-bridge` | Reads `public.tasks`, upserts `control_plane.tasks` + `crew_task_links`, writes audit |
| `crew_bridge.py` | CLI: `sync`, `heartbeat`, `watch` |
| `upsert-health` / `register-laptop` | Heartbeat path for agents/laptops |

## Typical agent flow

1. MCP: `create_task` / `claim_task` / `complete_task` (AI-Crew-Sync)
2. Bridge: `python3 control_plane/bridge/crew_bridge.py sync --key <task-key>`
3. Dashboard shows mirrored row under **tasks** (and audit `crew.sync`)

Or run a poller:

```bash
python3 control_plane/bridge/crew_bridge.py watch --interval 10 --agent developer
```

## Heartbeat

```bash
python3 control_plane/bridge/crew_bridge.py heartbeat \
  --agent developer \
  --hostname dev-laptop \
  --user-id 11111111-1111-1111-1111-111111111103
```

Requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in repo-root `.env`.
