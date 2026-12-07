from __future__ import annotations

import os
import sqlite3
from contextlib import closing
from pathlib import Path

DEFAULT_DB_PATH = "mini_task_manager.db"
DB_PATH_ENV_VAR = "TASK_MANAGER_DB_PATH"
DB_CONNECT_TIMEOUT_SECONDS = 10.0

CREATE_TASKS_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0 AND length(title) <= 200),
    description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    completed_at TEXT NULL
);
"""

CREATE_TASKS_COMPLETED_INDEX_SQL = """
CREATE INDEX IF NOT EXISTS idx_tasks_completed ON tasks (completed);
"""


def resolve_db_path(db_path: str | Path | None = None) -> Path:
    if db_path is not None and str(db_path).strip():
        return Path(db_path)
    env_path = os.getenv(DB_PATH_ENV_VAR)
    if env_path and env_path.strip():
        return Path(env_path.strip())
    return Path(DEFAULT_DB_PATH)


def connect(db_path: str | Path) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), timeout=DB_CONNECT_TIMEOUT_SECONDS)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: str | Path) -> None:
    resolved = Path(db_path)
    resolved.parent.mkdir(parents=True, exist_ok=True)
    with closing(connect(resolved)) as conn:
        with conn:
            conn.execute(CREATE_TASKS_TABLE_SQL)
            conn.execute(CREATE_TASKS_COMPLETED_INDEX_SQL)
