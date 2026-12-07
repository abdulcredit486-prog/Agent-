from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient

from task_manager.database import DB_CONNECT_TIMEOUT_SECONDS
from task_manager.main import create_app
from task_manager.routes import MAX_TASK_ID

CONTRACT_PATH = (
    Path(__file__).resolve().parents[2]
    / "_bmad-output"
    / "initiative-mini-task-manager"
    / "arch-spine-mini-task-manager"
    / "contract.yaml"
)


def test_openapi_matches_contract_yaml(client: TestClient) -> None:
    contract = yaml.safe_load(CONTRACT_PATH.read_text(encoding="utf-8"))
    openapi = client.app.openapi()

    assert set(openapi["paths"].keys()) == set(contract["paths"].keys())

    for path, contract_path_item in contract["paths"].items():
        openapi_path_item = openapi["paths"][path]
        for method in ("get", "post", "patch", "delete"):
            if method not in contract_path_item:
                assert method not in openapi_path_item
                continue
            assert method in openapi_path_item
            expected_codes = set(contract_path_item[method]["responses"].keys())
            actual_codes = set(openapi_path_item[method]["responses"].keys())
            assert actual_codes == expected_codes, f"{method.upper()} {path}"

    # Verify task_id bounds and strict PATCH payload schemas in generated OpenAPI
    for path in ("/api/tasks/{task_id}", "/api/tasks/{task_id}/complete"):
        get_or_delete = next(
            op
            for m, op in openapi["paths"][path].items()
            if m in ("get", "patch", "delete")
        )
        param = next(p for p in get_or_delete["parameters"] if p["name"] == "task_id")
        assert param["schema"]["minimum"] == 1
        assert param["schema"]["maximum"] == MAX_TASK_ID

    schemas = openapi["components"]["schemas"]
    for strict_schema in ("TaskUpdate", "TaskCompleteRequest"):
        assert schemas[strict_schema].get("additionalProperties") is False
        assert contract["components"]["schemas"][strict_schema].get("additionalProperties") is False


def test_app_works_without_lifespan_context_manager(tmp_path: Path) -> None:
    db_file = tmp_path / "no_lifespan.db"
    app = create_app(db_file)
    assert not db_file.exists()

    # Calling TestClient without `with` skips lifespan; lazy init handles it safely.
    plain_client = TestClient(app)
    listed = plain_client.get("/api/tasks")
    assert listed.status_code == 200
    assert listed.json() == {
        "tasks": [],
        "counts": {"pending": 0, "completed": 0, "total": 0},
    }

    created = plain_client.post("/api/tasks", json={"title": "Lazy init task"})
    assert created.status_code == 201
    assert plain_client.get("/api/tasks").json()["counts"]["total"] == 1


def test_sqlite_busy_lock_returns_503_and_other_db_error_returns_500(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def raise_locked(*_args: object, **_kwargs: object) -> object:
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr("task_manager.repository.connect", raise_locked)
    res_locked = client.get("/api/tasks")
    assert res_locked.status_code == 503
    assert res_locked.json() == {
        "detail": "Database is temporarily busy. Please try again."
    }

    def raise_other(*_args: object, **_kwargs: object) -> object:
        raise sqlite3.OperationalError("disk I/O error")

    monkeypatch.setattr("task_manager.repository.connect", raise_other)
    res_err = client.get("/api/tasks")
    assert res_err.status_code == 500
    assert res_err.json() == {"detail": "Database error occurred."}


def test_connect_uses_explicit_busy_timeout(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from task_manager import database

    captured: dict[str, object] = {}
    real_connect = sqlite3.connect

    def spy_connect(path_arg: str, **kwargs: object) -> sqlite3.Connection:
        captured["timeout"] = kwargs.get("timeout")
        return real_connect(path_arg, **kwargs)

    monkeypatch.setattr(database.sqlite3, "connect", spy_connect)
    conn = database.connect(tmp_path / "timeout.db")
    conn.close()
    assert captured["timeout"] == DB_CONNECT_TIMEOUT_SECONDS


def test_concurrent_requests_preserve_counts_and_avoid_500(client: TestClient) -> None:
    def create_one(index: int) -> int:
        res = client.post(
            "/api/tasks",
            json={"title": f"Concurrent task {index}", "description": f"item {index}"},
        )
        assert res.status_code == 201
        return res.json()["id"]

    with ThreadPoolExecutor(max_workers=6) as pool:
        created_ids = list(pool.map(create_one, range(18)))

    assert len(set(created_ids)) == 18

    def mutate_one(task_id: int) -> None:
        if task_id % 3 == 0:
            res = client.delete(f"/api/tasks/{task_id}")
            assert res.status_code == 204
        elif task_id % 2 == 0:
            res = client.patch(f"/api/tasks/{task_id}/complete", json={"completed": True})
            assert res.status_code == 200
        else:
            res = client.patch(f"/api/tasks/{task_id}", json={"title": f"Updated {task_id}"})
            assert res.status_code == 200

    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(mutate_one, created_ids))

    body = client.get("/api/tasks").json()
    counts = body["counts"]
    assert counts["total"] == len(body["tasks"]) == 12
    assert counts["pending"] + counts["completed"] == counts["total"]
    assert counts["completed"] == sum(1 for t in body["tasks"] if t["completed"])
