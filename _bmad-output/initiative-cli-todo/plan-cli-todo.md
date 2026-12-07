---
title: 'Command-line to-do list'
type: feature
ticket: ''
created: '2026-12-03'
status: built
baseline_revision: 'e043762cca0e421c7530385557659ef680574845'
route: oneshot
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - /home/abdulmasood/Developement-Agent/developer-agent/AGENTS.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** There is no way to keep a personal task list from the command line. Tasks cannot be added, marked complete, or listed, and nothing persists between runs.

**Approach:** Add one local command-line program, run as `python3 todo.py`, with three actions: add a task, mark a task complete by the number `list` prints, and list every task as open or complete. Tasks persist on disk between runs.

**Success signal:** After adding a task, listing shows it; after marking it complete, listing shows it complete; quitting and running the program again shows the same tasks.

</frozen-after-approval>

## Implementation Notes

Oneshot: this is a new program, well under 100 lines, and the repo has no product code to thread it through. [Survey](c3e47ac2-94ca-47b8-b3fd-3ccd51a9c7bd) found no CLI, storage, manifests, or `src/`. Do not modify `_bmad/`, `.agents/`, `skills-lock.json`, `.cursor/mcp.json`, or `_bmad-output/initiative-cli-todo/initiative-cli-todo.md`. Do not add a `src/` tree.

Put one stdlib Python script at the repo root, `todo.py`. Store tasks in a gitignored JSON file beside it. `add` appends the task text. `list` prints every task with a 1-based number and whether it is open or complete. `complete` takes that number. Missing arguments and unknown numbers print a short error and exit non-zero. `.gitignore` currently lists only `.befall/`; add the task file and `.venv/`. Replace the running-and-verifying TODO in `AGENTS.md` with the command `python3 todo.py` once the script exists.

The user chose `python3 todo.py`, complete-by-number, and a list of every task marked open or complete. `add` joins the words after the command into one task. Completing a task that is already complete leaves it complete. `todos.json` is deleted after the manual checks so sample tasks are not left behind.

Files changed: `todo.py`, `.gitignore` (ignore `.venv/` and `todos.json`), and `AGENTS.md` (name the program and replace the running TODO). Manual checks passed: add, list, complete, a second process still lists the task, and `complete 99` exits 1 without changing the file.

Resumed this plan with the program already in the tree. Re-ran those checks and removed `todos.json` afterward. Quick review reported no findings.

## Plan Change Log

## Review Triage Log

## Verification

**Manual checks (if no CLI):**
- `python3 todo.py add "Buy milk"` then `python3 todo.py list` — the new task appears as open.
- `python3 todo.py complete 1` then `python3 todo.py list` — that task appears complete.
- Run `python3 todo.py list` again in a new process — the same tasks are still there.
- `python3 todo.py complete 99` — a short error and a non-zero exit, and the file is unchanged.
