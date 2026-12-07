from __future__ import annotations

import sqlite3
import threading
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from task_manager.database import connect, init_db
from task_manager.schemas import TaskCounts, TaskListResponse, TaskResponse

_TASK_COLUMNS = (
    "id, title, description, completed, created_at, updated_at, completed_at"
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _row_to_task(row: sqlite3.Row) -> TaskResponse:
    return TaskResponse(
        id=int(row["id"]),
        title=row["title"],
        description=row["description"],
        completed=bool(row["completed"]),
        created_at=row["created_at"],
        updated_at=row["updated_at"],
        completed_at=row["completed_at"],
    )


class TaskRepository:
    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self._init_lock = threading.Lock()
        self._initialized = False

    def mark_initialized(self) -> None:
        self._initialized = True

    def _ensure_initialized(self) -> None:
        if self._initialized:
            return
        with self._init_lock:
            if not self._initialized:
                init_db(self.db_path)
                self._initialized = True

    def create(self, title: str, description: str = "") -> TaskResponse:
        self._ensure_initialized()
        now = _utc_now()
        with closing(connect(self.db_path)) as conn:
            with conn:
                cursor = conn.execute(
                    """
                    INSERT INTO tasks (title, description, completed, created_at, updated_at, completed_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (title, description, 0, now, now, None),
                )
                task_id = cursor.lastrowid
                row = conn.execute(
                    f"SELECT {_TASK_COLUMNS} FROM tasks WHERE id = ?",
                    (task_id,),
                ).fetchone()
        if row is None:
            raise RuntimeError("Inserted task could not be retrieved")
        return _row_to_task(row)

    def get(self, task_id: int) -> TaskResponse | None:
        self._ensure_initialized()
        with closing(connect(self.db_path)) as conn:
            with conn:
                row = conn.execute(
                    f"SELECT {_TASK_COLUMNS} FROM tasks WHERE id = ?",
                    (task_id,),
                ).fetchone()
        return _row_to_task(row) if row is not None else None

    def update(
        self,
        task_id: int,
        title: str | None = None,
        description: str | None = None,
        completed: bool | None = None,
    ) -> TaskResponse | None:
        self._ensure_initialized()
        with closing(connect(self.db_path)) as conn:
            with conn:
                conn.execute("BEGIN IMMEDIATE")
                row = conn.execute(
                    f"SELECT {_TASK_COLUMNS} FROM tasks WHERE id = ?",
                    (task_id,),
                ).fetchone()
                if row is None:
                    return None
                new_title = row["title"] if title is None else title
                new_description = (
                    row["description"] if description is None else description
                )
                completed_changed = completed is not None and completed != bool(
                    row["completed"]
                )
                if (
                    new_title == row["title"]
                    and new_description == row["description"]
                    and not completed_changed
                ):
                    return _row_to_task(row)
                now = _utc_now()
                new_completed = (
                    (1 if completed else 0)
                    if completed_changed
                    else int(row["completed"])
                )
                new_completed_at = (
                    (now if completed else None)
                    if completed_changed
                    else row["completed_at"]
                )
                conn.execute(
                    """
                    UPDATE tasks
                    SET title = ?, description = ?, completed = ?, updated_at = ?, completed_at = ?
                    WHERE id = ?
                    """,
                    (
                        new_title,
                        new_description,
                        new_completed,
                        now,
                        new_completed_at,
                        task_id,
                    ),
                )
                fresh = conn.execute(
                    f"SELECT {_TASK_COLUMNS} FROM tasks WHERE id = ?",
                    (task_id,),
                ).fetchone()
        if fresh is None:
            raise RuntimeError("Updated task could not be retrieved")
        return _row_to_task(fresh)

    def delete(self, task_id: int) -> bool:
        self._ensure_initialized()
        with closing(connect(self.db_path)) as conn:
            with conn:
                cursor = conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
                return cursor.rowcount > 0

    def list_with_counts(self) -> TaskListResponse:
        self._ensure_initialized()
        with closing(connect(self.db_path)) as conn:
            with conn:
                conn.execute("BEGIN")
                task_rows = conn.execute(
                    f"SELECT {_TASK_COLUMNS} FROM tasks ORDER BY id DESC"
                ).fetchall()
                counts_row = conn.execute(
                    """
                    SELECT
                        COALESCE(SUM(CASE WHEN completed = 0 THEN 1 ELSE 0 END), 0) AS pending,
                        COALESCE(SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END), 0) AS completed,
                        COUNT(*) AS total
                    FROM tasks
                    """
                ).fetchone()
        tasks = [_row_to_task(row) for row in task_rows]
        counts = TaskCounts(
            pending=int(counts_row["pending"]) if counts_row else 0,
            completed=int(counts_row["completed"]) if counts_row else 0,
            total=int(counts_row["total"]) if counts_row else 0,
        )
        return TaskListResponse(tasks=tasks, counts=counts)
