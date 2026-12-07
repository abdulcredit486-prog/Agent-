# Phase 6 — E2E dry run runbook

**Date:** 2026-12-07  
**Project:** Supabase `itqygswtsjuncikmykty` (Agent)  
**Task key:** `e2e-phase6-1`  
**Assignment:** `E2E Phase6 assignment 5a4e85` (`8f0f7cd6-b297-48f2-9a91-a8eab893f332`)  
**Overall:** **PASS** (with one noted partial on live MCP windows)

---

## Checklist

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Four BMAD roles available | **PASS** (seed) / **PARTIAL** (live MCP) | Seeded humans: po, ba, developer, tester. Live AI-Crew-Sync online at run: **developer**, **tester** only |
| 2 | PO assigns via control plane (SPA API path) | **PASS** | Auth login `po@example.com` → `POST /rest/v1/cp_assignments` → 201 |
| 3 | Agent claims/completes via MCP → mirrored | **PASS** | MCP claim/complete `e2e-phase6-1`; bridge sync → `claimed` then `done` in `control_plane.tasks` |
| 4 | Approval gate until human decides | **PASS** | `request-approval` → pending; PO saw pending; `decide-approval` → `approved` |
| 5 | Audit trail complete | **PASS** | `cp_audit` includes `crew.sync`, `approval.request`, `approval.approved` |
| 6 | No Netlify / GCP dependency | **PASS** | Stack is Supabase-only; no `netlify.toml`; Control API FastAPI frozen; dashboard via local Vite + Supabase backend |

---

## Steps executed

1. **PO login** — Supabase Auth password grant for `po@example.com` → 200.
2. **Create assignment** — PostgREST `cp_assignments` as PO (same path as Admin SPA).
3. **MCP create/claim/complete** — AI-Crew-Sync task `e2e-phase6-1`.
4. **Bridge sync** — `python3 control_plane/bridge/crew_bridge.py sync --key e2e-phase6-1` after claim and after complete.
5. **Link task → assignment** — set `assignment_id` on mirrored control task.
6. **Approval gate** — Edge `request-approval` (pending) → PO `decide-approval` (approved).
7. **Audit** — confirmed recent actions on `cp_audit`.

---

## How to re-run

```bash
# from repo root
python3 control_plane/bridge/crew_bridge.py sync --key e2e-phase6-1

# dashboard UI (Storage HTML URL will show source — use local Vite)
cd control_plane/admin_dashboard && npm run dev -- --host 127.0.0.1 --port 5173
# open http://127.0.0.1:5173/  (po@example.com + local human-only password)
```

Optional live MCP agents: open Cursor windows for `po`, `ba`, `developer`, `tester` on AI-Crew-Sync to clear the PARTIAL on item 1.

---

## Known limitation (dashboard hosting)

Supabase Storage serves `index.html` as `text/plain` with CSP sandbox, so the public Storage URL cannot run the SPA in-browser. Operational UI is **local Vite → live Supabase**. Backend hosting remains Supabase-only (no Netlify/GCP).

---

## Verdict

Phase 6 **PASS**. Initiative control-plane loop is proven end-to-end for assign → MCP claim/complete → bridge mirror → approval → audit.
