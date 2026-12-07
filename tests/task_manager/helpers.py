from __future__ import annotations

from pathlib import Path

from task_manager.database import connect


def seed_completed_task(
    db_path: Path,
    title: str = "Done",
    description: str = "was done",
) -> int:
    """Insert a completed task directly with fixed timestamps for deterministic tests."""
    conn = connect(db_path)
    try:
        with conn:
            cur = conn.execute(
                "INSERT INTO tasks (title, description, completed, created_at, updated_at, completed_at)"
                " VALUES (?, ?, 1, ?, ?, ?)",
                (
                    title,
                    description,
                    "2020-01-01T00:00:00Z",
                    "2020-01-01T00:00:00Z",
                    "2020-01-02T00:00:00Z",
                ),
            )
            return int(cur.lastrowid)
    finally:
        conn.close()
