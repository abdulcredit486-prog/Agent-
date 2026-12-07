# control_plane

BMAD Control Plane: **Supabase-only** schema package (+ frozen legacy FastAPI skeleton).

Isolated from `todo.py` and `task_manager/`.

**Canonical plan:** `_bmad-output/initiative-bmad-control-plane/plan-supabase-only.md`

## Hosting model

| Piece | Where |
|---|---|
| Data / Auth / REST / Realtime / Edge | Supabase |
| Admin Dashboard UI | **Netlify** (Vite SPA) — see `admin_dashboard/README.md` |
| Agent bus | AI-Crew-Sync MCP (local) |

No Google Cloud Control API. SPA host is Netlify because Supabase Storage cannot run HTML/JS as a website.

## Layout

```
control_plane/
  supabase/migrations/    # Phase 1 SQL (init + RLS + grants/realtime) — DONE
  supabase/seed.sql       # Phase 1 — DONE
  supabase/README.md      # Apply / verify guide
  supabase/functions/     # Phase 3 Edge Functions — DONE
  admin_dashboard/        # Phase 4 SPA — Netlify host; Storage bucket optional backup
  bridge/                 # Phase 5 AI-Crew-Sync mirror CLI — DONE
  .env.example
  main.py                 # FROZEN — do not extend
```

Schema details: `supabase/README.md`.

## Env

```bash
cp control_plane/.env.example control_plane/.env
```

Never commit `.env`.
