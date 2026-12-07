from __future__ import annotations

import re
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from task_manager.main import create_app
from tests.task_manager.helpers import seed_completed_task

ISO_UTC_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


def _sqlite_row_count(db_path: Path) -> int:
    conn = sqlite3.connect(str(db_path))
    try:
        row = conn.execute("SELECT COUNT(*) FROM tasks").fetchone()
        return int(row[0])
    finally:
        conn.close()


def test_create_valid_task_and_committed_in_sqlite(
    client: TestClient, db_path: Path
) -> None:
    response = client.post(
        "/api/tasks",
        json={"title": "Buy groceries", "description": "Milk and bread"},
    )
    assert response.status_code == 201
    data = response.json()

    assert isinstance(data["id"], int)
    assert data["id"] > 0
    assert data["title"] == "Buy groceries"
    assert data["description"] == "Milk and bread"
    assert data["completed"] is False
    assert data["completed_at"] is None
    assert ISO_UTC_PATTERN.match(data["created_at"])
    assert ISO_UTC_PATTERN.match(data["updated_at"])
    assert data["created_at"] == data["updated_at"]

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        row = conn.execute(
            "SELECT id, title, description, completed, created_at, updated_at, completed_at "
            "FROM tasks WHERE id = ?",
            (data["id"],),
        ).fetchone()
    finally:
        conn.close()

    assert row is not None
    assert row["id"] == data["id"]
    assert row["title"] == "Buy groceries"
    assert row["description"] == "Milk and bread"
    assert row["completed"] == 0
    assert row["created_at"] == data["created_at"]
    assert row["updated_at"] == data["updated_at"]
    assert row["completed_at"] is None


def test_create_task_omitted_description_defaults_to_empty(client: TestClient) -> None:
    response = client.post("/api/tasks", json={"title": "Call mum"})
    assert response.status_code == 201
    data = response.json()
    assert data["title"] == "Call mum"
    assert data["description"] == ""


def test_create_task_trims_padded_title(client: TestClient) -> None:
    response = client.post("/api/tasks", json={"title": "  Pay rent  "})
    assert response.status_code == 201
    data = response.json()
    assert data["title"] == "Pay rent"


@pytest.mark.parametrize(
    "payload",
    [
        {"title": ""},
        {"title": "   "},
        {"title": "\t\n "},
        {},
        {"title": None},
    ],
)
def test_create_task_rejects_blank_or_missing_title(
    client: TestClient, db_path: Path, payload: dict[str, object]
) -> None:
    seed = client.post("/api/tasks", json={"title": "Existing task"})
    assert seed.status_code == 201

    response = client.post("/api/tasks", json=payload)
    assert response.status_code == 422
    assert _sqlite_row_count(db_path) == 1
    assert len(client.get("/api/tasks").json()["tasks"]) == 1


def test_create_task_rejects_oversized_title(
    client: TestClient, db_path: Path
) -> None:
    seed = client.post("/api/tasks", json={"title": "Existing task"})
    assert seed.status_code == 201

    response = client.post("/api/tasks", json={"title": "a" * 201})
    assert response.status_code == 422
    assert _sqlite_row_count(db_path) == 1


def test_create_task_accepts_200_char_boundary_title(client: TestClient) -> None:
    exact = "a" * 200
    response = client.post("/api/tasks", json={"title": exact})
    assert response.status_code == 201
    assert response.json()["title"] == exact

    padded_exact = f"  {'b' * 200}  "
    padded_response = client.post("/api/tasks", json={"title": padded_exact})
    assert padded_response.status_code == 201
    assert padded_response.json()["title"] == "b" * 200


def test_create_task_rejects_oversized_description_and_accepts_1000(
    client: TestClient, db_path: Path
) -> None:
    seed = client.post("/api/tasks", json={"title": "Existing task"})
    assert seed.status_code == 201

    bad = client.post(
        "/api/tasks",
        json={"title": "Valid", "description": "d" * 1001},
    )
    assert bad.status_code == 422
    assert _sqlite_row_count(db_path) == 1

    boundary = client.post(
        "/api/tasks",
        json={"title": "Boundary description", "description": "d" * 1000},
    )
    assert boundary.status_code == 201
    assert boundary.json()["description"] == "d" * 1000


def test_list_empty_returns_empty_tasks_and_contract_counts(client: TestClient) -> None:
    response = client.get("/api/tasks")
    assert response.status_code == 200
    data = response.json()
    assert data["tasks"] == []
    assert set(data["counts"].keys()) == {"pending", "completed", "total"}
    assert data["counts"] == {"pending": 0, "completed": 0, "total": 0}


def test_list_orders_newest_first(client: TestClient) -> None:
    first = client.post("/api/tasks", json={"title": "Task A"})
    second = client.post("/api/tasks", json={"title": "Task B"})
    assert first.status_code == 201
    assert second.status_code == 201

    response = client.get("/api/tasks")
    assert response.status_code == 200
    tasks = response.json()["tasks"]
    assert [t["title"] for t in tasks] == ["Task B", "Task A"]
    assert tasks[0]["id"] > tasks[1]["id"]


def test_tasks_persist_across_app_restart(
    client: TestClient, db_path: Path
) -> None:
    assert client.post(
        "/api/tasks",
        json={"title": "Task A", "description": "First"},
    ).status_code == 201
    assert client.post(
        "/api/tasks",
        json={"title": "Task B", "description": "Second"},
    ).status_code == 201

    before = client.get("/api/tasks").json()

    restarted_app = create_app(db_path)
    with TestClient(restarted_app) as fresh_client:
        after = fresh_client.get("/api/tasks").json()

    assert after == before


def test_hostile_text_stored_verbatim_and_table_intact(
    client: TestClient, db_path: Path
) -> None:
    xss_title = "Review <script>alert(1)</script>"
    sql_title = "'); DROP TABLE tasks;--"

    res_xss = client.post("/api/tasks", json={"title": xss_title})
    res_sql = client.post("/api/tasks", json={"title": sql_title})
    assert res_xss.status_code == 201
    assert res_sql.status_code == 201

    listed = client.get("/api/tasks").json()["tasks"]
    assert [t["title"] for t in listed] == [sql_title, xss_title]
    assert _sqlite_row_count(db_path) == 2


def test_env_var_configures_db_path_for_create_app_without_args(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    configured_db = tmp_path / "env_configured.db"
    monkeypatch.setenv("TASK_MANAGER_DB_PATH", str(configured_db))

    app = create_app()
    assert not configured_db.exists()

    with TestClient(app) as env_client:
        res = env_client.post("/api/tasks", json={"title": "Env task"})
        assert res.status_code == 201

    assert configured_db.exists()
    assert _sqlite_row_count(configured_db) == 1


def test_list_counts_reflect_created_tasks(client: TestClient) -> None:
    for title in ("One", "Two", "Three"):
        assert client.post("/api/tasks", json={"title": title}).status_code == 201

    body = client.get("/api/tasks").json()
    assert body["counts"] == {"pending": 3, "completed": 0, "total": 3}


def _assert_counts_conserved(body: dict) -> None:
    counts = body["counts"]
    assert counts["pending"] + counts["completed"] == counts["total"]
    assert counts["total"] == len(body["tasks"])


def test_counts_for_mixed_pending_and_completed_tasks(
    client: TestClient, db_path: Path
) -> None:
    client.post("/api/tasks", json={"title": "Pending one"})
    client.post("/api/tasks", json={"title": "Pending two"})
    seed_completed_task(db_path, "Done one")

    body = client.get("/api/tasks").json()

    assert body["counts"] == {"pending": 2, "completed": 1, "total": 3}
    _assert_counts_conserved(body)


def test_empty_list_counts_are_zero_and_conserved(client: TestClient) -> None:
    body = client.get("/api/tasks").json()

    assert body["tasks"] == []
    assert body["counts"] == {"pending": 0, "completed": 0, "total": 0}
    _assert_counts_conserved(body)


def test_counts_update_after_each_create(client: TestClient) -> None:
    for expected in (1, 2, 3):
        assert client.post("/api/tasks", json={"title": f"Task {expected}"}).status_code == 201
        body = client.get("/api/tasks").json()
        assert body["counts"] == {"pending": expected, "completed": 0, "total": expected}
        _assert_counts_conserved(body)


def test_failed_create_does_not_change_counts(client: TestClient) -> None:
    client.post("/api/tasks", json={"title": "Keep me"})
    before = client.get("/api/tasks").json()["counts"]

    assert client.post("/api/tasks", json={"title": "   "}).status_code == 422
    assert client.post("/api/tasks", json={"title": "x" * 201}).status_code == 422

    after = client.get("/api/tasks").json()
    assert after["counts"] == before == {"pending": 1, "completed": 0, "total": 1}
    _assert_counts_conserved(after)


def test_counts_survive_fresh_app_instance(client: TestClient, db_path: Path) -> None:
    client.post("/api/tasks", json={"title": "Persisted"})
    seed_completed_task(db_path, "Persisted done")

    with TestClient(create_app(db_path)) as restarted:
        body = restarted.get("/api/tasks").json()

    assert body["counts"] == {"pending": 1, "completed": 1, "total": 2}
    _assert_counts_conserved(body)


def test_summary_bar_is_wired_to_server_counts(client: TestClient) -> None:
    # Verifies the served HTML/JS wiring; UI DOM behavior is verified by `npm test`.
    html = client.get("/").text
    for element_id, label in (
        ("count-total", "Total"),
        ("count-pending", "Pending"),
        ("count-completed", "Completed"),
    ):
        assert re.search(rf"<dt>\s*{label}\s*</dt>", html), label
        assert re.search(rf'<dd\s+id="{element_id}"\s*>\s*0\s*</dd>', html), element_id

    js = client.get("/static/app.js").text
    assert "renderCounts(data.counts)" in js
    # Each element is fed by the matching server field (guards against swaps).
    for var, field in (
        ("countTotal", "total"),
        ("countPending", "pending"),
        ("countCompleted", "completed"),
    ):
        assert f"show({var}, safeCounts.{field})" in js, var
    for element_id, var in (
        ("count-total", "countTotal"),
        ("count-pending", "countPending"),
        ("count-completed", "countCompleted"),
    ):
        assert f'const {var} = document.getElementById("{element_id}")' in js


@pytest.mark.parametrize("field", ["title", "description"])
def test_create_task_rejects_nul_character_with_422(
    client: TestClient, db_path: Path, field: str
) -> None:
    payload = {"title": "ok", "description": "ok"}
    payload[field] = "bad\x00text"

    res = client.post("/api/tasks", json=payload)

    assert res.status_code == 422
    assert _sqlite_row_count(db_path) == 0


def test_create_task_rejects_lone_surrogate_with_422(
    client: TestClient, db_path: Path
) -> None:
    res = client.post(
        "/api/tasks",
        content='{"title": "bad\\ud800"}',
        headers={"Content-Type": "application/json"},
    )

    assert res.status_code == 422
    assert _sqlite_row_count(db_path) == 0


def test_explicit_db_path_wins_over_env_var(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env_db = tmp_path / "env.db"
    explicit_db = tmp_path / "explicit.db"
    monkeypatch.setenv("TASK_MANAGER_DB_PATH", str(env_db))

    with TestClient(create_app(explicit_db)) as explicit_client:
        assert explicit_client.post("/api/tasks", json={"title": "T"}).status_code == 201

    assert _sqlite_row_count(explicit_db) == 1
    assert not env_db.exists()


def test_blank_env_var_falls_back_to_default_path(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from task_manager.database import DEFAULT_DB_PATH, resolve_db_path

    monkeypatch.setenv("TASK_MANAGER_DB_PATH", "   ")

    assert resolve_db_path() == Path(DEFAULT_DB_PATH)


def test_static_ui_and_assets_served_and_safe(client: TestClient) -> None:
    index_res = client.get("/")
    assert index_res.status_code == 200
    assert "text/html" in index_res.headers["content-type"]
    assert 'id="task-form"' in index_res.text
    assert 'id="task-list"' in index_res.text
    assert 'id="empty-state"' in index_res.text
    assert 'id="form-error"' in index_res.text
    assert 'id="list-error"' in index_res.text
    assert 'id="status-announcement"' in index_res.text
    assert 'role="alert"' in index_res.text

    js_res = client.get("/static/app.js")
    assert js_res.status_code == 200
    assert "innerHTML" not in js_res.text
    assert "textContent" in js_res.text

    css_res = client.get("/static/styles.css")
    assert css_res.status_code == 200
    assert ".completed" in css_res.text

    app_js_path = (
        Path(__file__).resolve().parents[2] / "task_manager" / "static" / "app.js"
    )
    assert "innerHTML" not in app_js_path.read_text(encoding="utf-8")
