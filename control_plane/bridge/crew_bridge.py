#!/usr/bin/env python3
"""AI-Crew-Sync ↔ Supabase control-plane bridge (Phase 5).

Mirrors public.tasks into control_plane via the crew-sync-bridge Edge Function,
and publishes health heartbeats via upsert-health.

Examples:
  python3 control_plane/bridge/crew_bridge.py sync
  python3 control_plane/bridge/crew_bridge.py sync --key refactor-auth
  python3 control_plane/bridge/crew_bridge.py heartbeat --agent developer --hostname dev-laptop
  python3 control_plane/bridge/crew_bridge.py watch --interval 10
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


def load_env() -> None:
    root = Path(__file__).resolve().parents[2]
    for candidate in (root / ".env", root / "control_plane" / ".env"):
        if not candidate.exists():
            continue
        for line in candidate.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def require_env(*keys: str) -> None:
    missing = [k for k in keys if not os.environ.get(k)]
    if missing:
        raise SystemExit(f"Missing env: {', '.join(missing)}")


def invoke(name: str, body: dict | None = None, method: str = "POST") -> dict:
    require_env("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY")
    base = os.environ["SUPABASE_URL"].rstrip("/")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    url = f"{base}/functions/v1/{name}"
    data = None if body is None or method == "GET" else json.dumps(body).encode()
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {key}",
            "apikey": key,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            raw = resp.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode()
        raise SystemExit(f"{name} failed ({exc.code}): {detail}") from exc


def cmd_sync(args: argparse.Namespace) -> None:
    payload: dict = {"limit": args.limit}
    if args.key:
        payload = {"key": args.key}
    if args.crew_task_id:
        payload = {"crew_task_id": args.crew_task_id}
    result = invoke("crew-sync-bridge", payload)
    print(json.dumps(result, indent=2))


def cmd_heartbeat(args: argparse.Namespace) -> None:
    detail = {
        "agent": args.agent,
        "hostname": args.hostname,
        "activity": args.activity,
        "source": "crew_bridge.py",
    }
    health = invoke(
        "upsert-health",
        {
            "subject_type": "agent",
            "subject_id": args.agent,
            "status": args.status,
            "detail": detail,
        },
    )
    print(json.dumps({"health": health}, indent=2))

    if args.user_id and args.hostname:
        reg = invoke(
            "register-laptop",
            {
                "user_id": args.user_id,
                "hostname": args.hostname,
                "label": args.label or args.hostname,
                "role": args.agent if args.agent in {"po", "ba", "developer", "tester"} else None,
                "agent_handle": args.agent,
            },
        )
        print(json.dumps({"session": reg}, indent=2))


def cmd_watch(args: argparse.Namespace) -> None:
    print(f"watching every {args.interval}s (ctrl+c to stop)", file=sys.stderr)
    while True:
        result = invoke("crew-sync-bridge", {"limit": args.limit})
        print(
            json.dumps(
                {
                    "ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "count": result.get("count", 0),
                }
            ),
            flush=True,
        )
        if args.agent:
            invoke(
                "upsert-health",
                {
                    "subject_type": "agent",
                    "subject_id": args.agent,
                    "status": "ok",
                    "detail": {"source": "crew_bridge.watch"},
                },
            )
        time.sleep(args.interval)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    sync = sub.add_parser("sync", help="Mirror crew tasks into control_plane")
    sync.add_argument("--key", help="Single crew task key")
    sync.add_argument("--crew-task-id", help="Single crew task UUID")
    sync.add_argument("--limit", type=int, default=50)
    sync.set_defaults(func=cmd_sync)

    hb = sub.add_parser("heartbeat", help="Publish agent/laptop health")
    hb.add_argument("--agent", required=True, help="Agent handle, e.g. developer")
    hb.add_argument("--hostname", help="Laptop hostname for register-laptop")
    hb.add_argument("--user-id", help="control_plane.users id for register-laptop")
    hb.add_argument("--label", help="Laptop label")
    hb.add_argument("--activity", default="bridging")
    hb.add_argument("--status", default="ok", choices=["ok", "degraded", "down"])
    hb.set_defaults(func=cmd_heartbeat)

    watch = sub.add_parser("watch", help="Poll sync loop")
    watch.add_argument("--interval", type=int, default=15)
    watch.add_argument("--limit", type=int, default=50)
    watch.add_argument("--agent", help="Also heartbeat this agent handle")
    watch.set_defaults(func=cmd_watch)

    return parser


def main() -> None:
    load_env()
    parser = build_parser()
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
