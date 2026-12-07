from __future__ import annotations

import re
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from task_manager.database import connect
from task_manager.main import create_app
from task_manager.routes import MAX_TASK_ID
from tests.task_manager.helpers import seed_completed_task

ISO_UTC_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


def _create(client: TestClient, title: str = "Draft spec", description: str = "Initial") -> dict:
    res = client.post("/api/tasks", json={"title": title, "description": description})
    assert res.status_code == 201
    return res.json()


def _set_old_timestamps(db_path: Path, task_id: int) -> None:
    conn = connect(db_path)
    try:
        with conn:
            conn.execute(
                "UPDATE tasks SET created_at = ?, updated_at = ? WHERE id = ?",
                ("2020-01-01T00:00:00Z", "2020-01-01T00:00:00Z", task_id),
            )
    finally:
        conn.close()


def test_full_update_changes_only_title_description_updated_at(
    client: TestClient, db_path: Path
) -> None:
    task = _create(client)
    _set_old_timestamps(db_path, task["id"])
    before = client.get(f"/api/tasks/{task['id']}").json()

    res = client.patch(
        f"/api/tasks/{task['id']}", json={"title": "Finalize spec", "description": "Reviewed"}
    )

    assert res.status_code == 200
    body = res.json()
    assert body["title"] == "Finalize spec"
    assert body["description"] == "Reviewed"
    for key in ("id", "completed", "created_at", "completed_at"):
        assert body[key] == before[key]
    assert body["updated_at"] != before["updated_at"]
    assert client.get(f"/api/tasks/{task['id']}").json() == body
    assert client.get("/api/tasks").json()["tasks"][0] == body


def test_identical_values_leave_updated_at_unchanged(client: TestClient, db_path: Path) -> None:
    task = _create(client, "Same", "same")
    _set_old_timestamps(db_path, task["id"])
    before = client.get(f"/api/tasks/{task['id']}").json()

    res = client.patch(f"/api/tasks/{task['id']}", json={"title": " Same ", "description": "same"})

    assert res.status_code == 200
    assert res.json() == before
    assert res.json()["updated_at"] == "2020-01-01T00:00:00Z"


def test_title_only_preserves_description(client: TestClient) -> None:
    task = _create(client, "Write report", "Q4 numbers")
    res = client.patch(f"/api/tasks/{task['id']}", json={"title": "Write final report"})
    assert res.status_code == 200
    assert res.json()["title"] == "Write final report"
    assert res.json()["description"] == "Q4 numbers"


def test_description_only_preserves_title(client: TestClient) -> None:
    task = _create(client, "Keep title", "old")
    res = client.patch(f"/api/tasks/{task['id']}", json={"description": "new"})
    assert res.status_code == 200
    assert res.json()["title"] == "Keep title"
    assert res.json()["description"] == "new"


def test_clear_description(client: TestClient) -> None:
    task = _create(client)
    res = client.patch(f"/api/tasks/{task['id']}", json={"description": ""})
    assert res.status_code == 200
    assert res.json()["description"] == ""


def test_title_is_trimmed(client: TestClient) -> None:
    task = _create(client)
    res = client.patch(f"/api/tasks/{task['id']}", json={"title": "  Padded  "})
    assert res.status_code == 200
    assert res.json()["title"] == "Padded"


def test_boundary_lengths_accepted(client: TestClient) -> None:
    task = _create(client)
    res = client.patch(
        f"/api/tasks/{task['id']}", json={"title": "t" * 200, "description": "d" * 1000}
    )
    assert res.status_code == 200
    assert res.json()["title"] == "t" * 200
    assert res.json()["description"] == "d" * 1000


@pytest.mark.parametrize(
    "payload",
    [
        {"title": "   "},
        {"title": ""},
        {"title": "x" * 201},
        {"description": "x" * 1001},
        {},
        {"title": None},
        {"description": None},
        {"completed": None},
        {"completed": "yes"},
        {"completed": "true"},
        {"completed": 1},
        {"completed": 0},
        {"completed": []},
        {"title": "bad\x00text"},
        {"description": "bad\x00text"},
    ],
)
def test_invalid_payload_returns_422_and_leaves_task_unchanged(
    client: TestClient, payload: dict
) -> None:
    task = _create(client)
    res = client.patch(f"/api/tasks/{task['id']}", json=payload)
    assert res.status_code == 422
    assert client.get(f"/api/tasks/{task['id']}").json() == task


@pytest.mark.parametrize("field", ["title", "description"])
def test_lone_surrogate_returns_422(client: TestClient, field: str) -> None:
    task = _create(client)
    res = client.patch(
        f"/api/tasks/{task['id']}",
        content='{"%s": "bad\\ud800"}' % field,
        headers={"Content-Type": "application/json"},
    )
    assert res.status_code == 422
    assert client.get(f"/api/tasks/{task['id']}").json() == task


def test_patch_title_and_completed_applies_both_in_one_write(
    client: TestClient, db_path: Path
) -> None:
    task = _create(client)
    _set_old_timestamps(db_path, task["id"])
    before = client.get(f"/api/tasks/{task['id']}").json()

    res = client.patch(
        f"/api/tasks/{task['id']}", json={"title": "New", "completed": True}
    )

    assert res.status_code == 200
    body = res.json()
    assert body["title"] == "New"
    assert body["description"] == before["description"]
    assert body["created_at"] == before["created_at"]
    assert body["completed"] is True
    assert body["completed_at"] is not None
    assert ISO_UTC_PATTERN.match(body["completed_at"])
    assert body["updated_at"] != before["updated_at"]
    assert body["updated_at"] == body["completed_at"]
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 0,
        "completed": 1,
        "total": 1,
    }


@pytest.mark.parametrize(
    "payload",
    [
        {"unknown": 1},
        {"title": "Valid", "comleted": True},
        {"description": "Valid", "extra": "ignored-no-more"},
    ],
)
def test_patch_rejects_unknown_keys_with_422(client: TestClient, payload: dict) -> None:
    task = _create(client)
    res = client.patch(f"/api/tasks/{task['id']}", json=payload)
    assert res.status_code == 422
    assert client.get(f"/api/tasks/{task['id']}").json() == task


def test_unknown_id_returns_404(client: TestClient) -> None:
    for task_id in (999, MAX_TASK_ID):
        for call in (client.get, lambda url: client.patch(url, json={"title": "Valid"})):
            res = call(f"/api/tasks/{task_id}")
            assert res.status_code == 404
            assert res.json() == {"detail": "Task not found"}


@pytest.mark.parametrize(
    "task_id",
    ["0", "-1", "abc", str(MAX_TASK_ID + 1), "99999999999999999999"],
)
def test_invalid_id_returns_422(client: TestClient, task_id: str) -> None:
    assert client.get(f"/api/tasks/{task_id}").status_code == 422
    assert client.patch(f"/api/tasks/{task_id}", json={"title": "Valid"}).status_code == 422


def test_unknown_id_with_bad_payload_returns_422(client: TestClient) -> None:
    assert client.patch("/api/tasks/999", json={"title": " "}).status_code == 422


def test_edit_keeps_lifecycle_counts_and_order(client: TestClient, db_path: Path) -> None:
    done_id = seed_completed_task(db_path)
    pending = _create(client, "Pending", "p")
    other = _create(client, "Other", "o")
    before = client.get("/api/tasks").json()

    assert client.patch(f"/api/tasks/{done_id}", json={"title": "Edited done"}).status_code == 200
    assert client.patch(f"/api/tasks/{pending['id']}", json={"title": "Edited pending"}).status_code == 200

    after = client.get("/api/tasks").json()
    assert after["counts"] == before["counts"]
    assert [t["id"] for t in after["tasks"]] == [t["id"] for t in before["tasks"]]
    by_id = {t["id"]: t for t in after["tasks"]}
    assert by_id[done_id]["completed"] is True
    assert by_id[done_id]["completed_at"] == "2020-01-02T00:00:00Z"
    assert by_id[pending["id"]]["completed"] is False
    assert by_id[other["id"]] == other


def test_update_persists_across_fresh_app_instance(client: TestClient, db_path: Path) -> None:
    task = _create(client)
    client.patch(f"/api/tasks/{task['id']}", json={"title": "Persisted", "description": "yes"})
    with TestClient(create_app(db_path)) as restarted:
        body = restarted.get(f"/api/tasks/{task['id']}").json()
    assert body["title"] == "Persisted"
    assert body["description"] == "yes"


@pytest.mark.parametrize("text", ["'); DROP TABLE tasks;--", "<script>alert(1)</script>"])
def test_hostile_text_stored_verbatim(client: TestClient, db_path: Path, text: str) -> None:
    task = _create(client)
    res = client.patch(f"/api/tasks/{task['id']}", json={"title": text, "description": text})
    assert res.status_code == 200
    assert res.json()["title"] == text
    assert res.json()["description"] == text
    conn = sqlite3.connect(str(db_path))
    try:
        assert conn.execute("SELECT COUNT(*) FROM tasks").fetchone()[0] == 1
    finally:
        conn.close()


def test_static_edit_controls_are_wired(client: TestClient) -> None:
    # Checks HTTP-served wiring; full UI behavior is tested via `npm test`.
    js = client.get("/static/app.js").text
    assert "innerHTML" not in js
    assert 'textContent = "Edit"' in js
    assert 'textContent = "Save"' in js
    assert 'textContent = "Cancel"' in js
    assert 'method: "PATCH"' in js
    assert "`/api/tasks/${task.id}`" in js
    assert "task-actions" in js
    assert 'setAttribute("role", "alert")' in js
    assert 'setAttribute("aria-label", `Edit task: ${task.title}`)' in js
    assert "activeEdit.saving" in js
    css = client.get("/static/styles.css").text
    for selector in (".btn-secondary", ".task-actions", ".task-edit-form", ".task-edit-error"):
        assert selector in css


def test_complete_without_body_marks_task_completed_and_shifts_counts(
    client: TestClient, db_path: Path
) -> None:
    first = _create(client, "First task", "First desc")
    _create(client, "Second task", "Second desc")
    _set_old_timestamps(db_path, first["id"])
    before = client.get(f"/api/tasks/{first['id']}").json()
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 2,
        "completed": 0,
        "total": 2,
    }

    res = client.patch(f"/api/tasks/{first['id']}/complete")

    assert res.status_code == 200
    body = res.json()
    assert body["completed"] is True
    assert body["completed_at"] is not None
    assert ISO_UTC_PATTERN.match(body["completed_at"])
    assert body["updated_at"] != before["updated_at"]
    for key in ("id", "title", "description", "created_at"):
        assert body[key] == before[key]
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 1,
        "completed": 1,
        "total": 2,
    }


@pytest.mark.parametrize("payload", [{"completed": True}, {}])
def test_complete_with_explicit_true_or_empty_object(
    client: TestClient, payload: dict
) -> None:
    task = _create(client, "Explicit complete", "Details")

    res = client.patch(f"/api/tasks/{task['id']}/complete", json=payload)

    assert res.status_code == 200
    body = res.json()
    assert body["completed"] is True
    assert body["completed_at"] is not None
    assert ISO_UTC_PATTERN.match(body["completed_at"])
    assert body["title"] == "Explicit complete"
    assert body["description"] == "Details"
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 0,
        "completed": 1,
        "total": 1,
    }


def test_complete_false_reverts_completed_task_to_pending(
    client: TestClient, db_path: Path
) -> None:
    done_id = seed_completed_task(db_path, "Already done")
    before = client.get(f"/api/tasks/{done_id}").json()
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 0,
        "completed": 1,
        "total": 1,
    }

    res = client.patch(f"/api/tasks/{done_id}/complete", json={"completed": False})

    assert res.status_code == 200
    body = res.json()
    assert body["completed"] is False
    assert body["completed_at"] is None
    assert body["updated_at"] != before["updated_at"]
    for key in ("id", "title", "description", "created_at"):
        assert body[key] == before[key]
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 1,
        "completed": 0,
        "total": 1,
    }


def test_main_patch_toggles_completed_both_ways(
    client: TestClient, db_path: Path
) -> None:
    task = _create(client, "Main PATCH toggle", "Keep me")
    _set_old_timestamps(db_path, task["id"])

    completed_res = client.patch(
        f"/api/tasks/{task['id']}", json={"completed": True}
    )
    assert completed_res.status_code == 200
    completed_body = completed_res.json()
    assert completed_body["completed"] is True
    assert completed_body["completed_at"] is not None
    assert ISO_UTC_PATTERN.match(completed_body["completed_at"])
    assert completed_body["title"] == "Main PATCH toggle"
    assert completed_body["description"] == "Keep me"
    assert completed_body["created_at"] == "2020-01-01T00:00:00Z"
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 0,
        "completed": 1,
        "total": 1,
    }

    pending_res = client.patch(
        f"/api/tasks/{task['id']}", json={"completed": False}
    )
    assert pending_res.status_code == 200
    pending_body = pending_res.json()
    assert pending_body["completed"] is False
    assert pending_body["completed_at"] is None
    assert pending_body["title"] == "Main PATCH toggle"
    assert pending_body["description"] == "Keep me"
    assert client.get("/api/tasks").json()["counts"] == {
        "pending": 1,
        "completed": 0,
        "total": 1,
    }


def test_idempotent_completion_does_not_rewrite_timestamps(
    client: TestClient, db_path: Path
) -> None:
    done_id = seed_completed_task(db_path, "Seeded done")
    done_before = client.get(f"/api/tasks/{done_id}").json()

    for res in (
        client.patch(f"/api/tasks/{done_id}/complete"),
        client.patch(f"/api/tasks/{done_id}/complete", json={"completed": True}),
        client.patch(f"/api/tasks/{done_id}", json={"completed": True}),
    ):
        assert res.status_code == 200
        assert res.json() == done_before
        assert res.json()["completed_at"] == "2020-01-02T00:00:00Z"
        assert res.json()["updated_at"] == "2020-01-01T00:00:00Z"

    pending = _create(client, "Still pending", "Pending desc")
    _set_old_timestamps(db_path, pending["id"])
    pending_before = client.get(f"/api/tasks/{pending['id']}").json()

    for res in (
        client.patch(f"/api/tasks/{pending['id']}/complete", json={"completed": False}),
        client.patch(f"/api/tasks/{pending['id']}", json={"completed": False}),
    ):
        assert res.status_code == 200
        assert res.json() == pending_before
        assert res.json()["completed_at"] is None
        assert res.json()["updated_at"] == "2020-01-01T00:00:00Z"

    # Title edit with same completed=True updates title & updated_at but keeps completed_at
    combined_same_state = client.patch(
        f"/api/tasks/{done_id}", json={"title": "Renamed done", "completed": True}
    )
    assert combined_same_state.status_code == 200
    assert combined_same_state.json()["title"] == "Renamed done"
    assert combined_same_state.json()["completed"] is True
    assert combined_same_state.json()["completed_at"] == "2020-01-02T00:00:00Z"
    assert combined_same_state.json()["updated_at"] != "2020-01-01T00:00:00Z"


def test_complete_route_rejects_unknown_keys_and_leaves_task_unchanged(
    client: TestClient,
) -> None:
    task = _create(client)
    before = client.get("/api/tasks").json()

    for payload in ({"comleted": False}, {"title": "x"}):
        res = client.patch(f"/api/tasks/{task['id']}/complete", json=payload)
        assert res.status_code == 422
        assert client.get("/api/tasks").json() == before

    res = client.patch(f"/api/tasks/{task['id']}/complete", json={})
    assert res.status_code == 200
    assert res.json()["completed"] is True


@pytest.mark.parametrize("bad_value", ["yes", "true", 1, 0, None, []])
def test_complete_route_rejects_bad_completed_values(
    client: TestClient, bad_value: object
) -> None:
    task = _create(client)
    before = client.get("/api/tasks").json()

    res = client.patch(f"/api/tasks/{task['id']}/complete", json={"completed": bad_value})

    assert res.status_code == 422
    assert client.get("/api/tasks").json() == before


@pytest.mark.parametrize(
    ("content", "content_type"),
    [
        ("[]", "application/json"),
        ('"true"', "application/json"),
        ("1", "application/json"),
        ("true", "application/json"),
        ("null", "application/json"),
        ("{bad", "application/json"),
        ("not-json", "text/plain"),
    ],
)
def test_complete_route_rejects_non_object_or_malformed_body(
    client: TestClient, content: str, content_type: str
) -> None:
    task = _create(client)
    before = client.get("/api/tasks").json()

    res = client.patch(
        f"/api/tasks/{task['id']}/complete",
        content=content,
        headers={"Content-Type": content_type},
    )

    assert res.status_code == 422
    assert client.get("/api/tasks").json() == before


def test_complete_unknown_id_returns_404_and_preserves_state(
    client: TestClient,
) -> None:
    _create(client, "Keep me")
    before = client.get("/api/tasks").json()

    for task_id in (999, MAX_TASK_ID):
        for res in (
            client.patch(f"/api/tasks/{task_id}/complete"),
            client.patch(f"/api/tasks/{task_id}/complete", json={"completed": True}),
            client.patch(f"/api/tasks/{task_id}/complete", json={"completed": False}),
            client.patch(f"/api/tasks/{task_id}", json={"completed": True}),
        ):
            assert res.status_code == 404
            assert res.json() == {"detail": "Task not found"}

    assert client.get("/api/tasks").json() == before


def test_complete_unknown_id_with_bad_payload_returns_422(
    client: TestClient,
) -> None:
    assert (
        client.patch("/api/tasks/999/complete", json={"completed": "yes"}).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/tasks/999/complete",
            content="[]",
            headers={"Content-Type": "application/json"},
        ).status_code
        == 422
    )
    assert client.patch("/api/tasks/999", json={"completed": "yes"}).status_code == 422


@pytest.mark.parametrize(
    "task_id",
    ["0", "-1", "abc", str(MAX_TASK_ID + 1), "99999999999999999999"],
)
def test_complete_invalid_id_returns_422(client: TestClient, task_id: str) -> None:
    assert client.patch(f"/api/tasks/{task_id}/complete").status_code == 422


def test_count_conservation_and_order_across_completions(
    client: TestClient, db_path: Path
) -> None:
    done_id = seed_completed_task(db_path, "Seeded D")
    task_a = _create(client, "Task A")
    task_b = _create(client, "Task B")
    task_c = _create(client, "Task C")
    expected_ids = [task_c["id"], task_b["id"], task_a["id"], done_id]

    def _assert_invariants(expected_counts: dict[str, int]) -> dict:
        body = client.get("/api/tasks").json()
        counts = body["counts"]
        assert counts == expected_counts
        assert counts["pending"] + counts["completed"] == counts["total"]
        assert counts["total"] == len(body["tasks"])
        assert [t["id"] for t in body["tasks"]] == expected_ids
        by_id = {t["id"]: t for t in body["tasks"]}
        assert by_id[task_b["id"]] == task_b
        return by_id

    _assert_invariants({"pending": 3, "completed": 1, "total": 4})

    assert client.patch(f"/api/tasks/{task_a['id']}/complete").status_code == 200
    _assert_invariants({"pending": 2, "completed": 2, "total": 4})

    assert (
        client.patch(f"/api/tasks/{task_c['id']}", json={"completed": True}).status_code
        == 200
    )
    _assert_invariants({"pending": 1, "completed": 3, "total": 4})

    assert (
        client.patch(f"/api/tasks/{done_id}/complete", json={"completed": False}).status_code
        == 200
    )
    by_id = _assert_invariants({"pending": 2, "completed": 2, "total": 4})
    assert by_id[done_id]["completed"] is False
    assert by_id[done_id]["completed_at"] is None


def test_completion_persists_across_fresh_app_instance(
    client: TestClient, db_path: Path
) -> None:
    pending = _create(client, "Finish story")
    done_id = seed_completed_task(db_path, "Reopen me")

    completed = client.patch(f"/api/tasks/{pending['id']}/complete").json()
    reopened = client.patch(
        f"/api/tasks/{done_id}/complete", json={"completed": False}
    ).json()

    with TestClient(create_app(db_path)) as restarted:
        fetched_completed = restarted.get(f"/api/tasks/{pending['id']}").json()
        fetched_reopened = restarted.get(f"/api/tasks/{done_id}").json()
        listing = restarted.get("/api/tasks").json()

    assert fetched_completed == completed
    assert fetched_completed["completed"] is True
    assert fetched_completed["completed_at"] == completed["completed_at"]
    assert fetched_reopened == reopened
    assert fetched_reopened["completed"] is False
    assert fetched_reopened["completed_at"] is None
    assert listing["counts"] == {"pending": 1, "completed": 1, "total": 2}


def test_static_toggle_controls_are_wired(client: TestClient) -> None:
    # Checks HTTP-served wiring; full UI behavior is tested via `npm test`.
    js = client.get("/static/app.js").text
    assert "innerHTML" not in js
    assert 'toggle.type = "checkbox"' in js
    assert "`/api/tasks/${task.id}/complete`" in js
    assert "const targetCompleted = toggle.checked" in js
    assert "pendingToggles" in js
    assert 'setAttribute("aria-label", `Mark complete: ${task.title}`)' in js

    css = client.get("/static/styles.css").text
    assert ".task-toggle" in css


def _counts(client: TestClient) -> dict:
    return client.get("/api/tasks").json()["counts"]


def test_delete_pending_task_returns_204_and_shifts_counts(
    client: TestClient, db_path: Path
) -> None:
    pending = _create(client, "Pay rent")
    done_id = seed_completed_task(db_path)
    assert _counts(client) == {"pending": 1, "completed": 1, "total": 2}

    res = client.delete(f"/api/tasks/{pending['id']}")

    assert res.status_code == 204
    assert res.content == b""
    assert client.get(f"/api/tasks/{pending['id']}").status_code == 404
    body = client.get("/api/tasks").json()
    assert [t["id"] for t in body["tasks"]] == [done_id]
    assert body["counts"] == {"pending": 0, "completed": 1, "total": 1}


def test_delete_completed_task_empties_list(client: TestClient, db_path: Path) -> None:
    done_id = seed_completed_task(db_path)

    res = client.delete(f"/api/tasks/{done_id}")

    assert res.status_code == 204
    assert res.content == b""
    body = client.get("/api/tasks").json()
    assert body["tasks"] == []
    assert body["counts"] == {"pending": 0, "completed": 0, "total": 0}


def test_delete_unknown_id_returns_404_and_changes_nothing(client: TestClient) -> None:
    _create(client, "Keep me")
    before = client.get("/api/tasks").json()

    for task_id in (999, MAX_TASK_ID):
        res = client.delete(f"/api/tasks/{task_id}")
        assert res.status_code == 404
        assert res.json() == {"detail": "Task not found"}

    assert client.get("/api/tasks").json() == before


def test_repeat_delete_returns_404(client: TestClient) -> None:
    task = _create(client)
    assert client.delete(f"/api/tasks/{task['id']}").status_code == 204
    res = client.delete(f"/api/tasks/{task['id']}")
    assert res.status_code == 404
    assert res.json() == {"detail": "Task not found"}


@pytest.mark.parametrize(
    "task_id",
    ["0", "-1", "abc", str(MAX_TASK_ID + 1), "99999999999999999999"],
)
def test_delete_invalid_id_returns_422_and_deletes_nothing(
    client: TestClient, task_id: str
) -> None:
    _create(client)
    before = client.get("/api/tasks").json()
    assert client.delete(f"/api/tasks/{task_id}").status_code == 422
    assert client.get("/api/tasks").json() == before


def test_delete_leaves_other_tasks_untouched(client: TestClient, db_path: Path) -> None:
    done_id = seed_completed_task(db_path)
    first = _create(client, "First")
    middle = _create(client, "Middle")
    last = _create(client, "Last")
    before = {t["id"]: t for t in client.get("/api/tasks").json()["tasks"]}

    assert client.delete(f"/api/tasks/{middle['id']}").status_code == 204

    body = client.get("/api/tasks").json()
    assert [t["id"] for t in body["tasks"]] == [last["id"], first["id"], done_id]
    for task in body["tasks"]:
        assert task == before[task["id"]]
    counts = body["counts"]
    assert counts == {"pending": 2, "completed": 1, "total": 3}
    assert counts["pending"] + counts["completed"] == counts["total"] == len(body["tasks"])


def test_delete_does_not_reuse_ids(client: TestClient) -> None:
    _create(client, "Older")
    newest = _create(client, "Newest")
    assert client.delete(f"/api/tasks/{newest['id']}").status_code == 204
    created = _create(client, "After delete")
    assert created["id"] > newest["id"]


def test_delete_persists_across_fresh_app_instance(client: TestClient, db_path: Path) -> None:
    gone = _create(client, "Gone")
    _create(client, "Stays")
    assert client.delete(f"/api/tasks/{gone['id']}").status_code == 204
    expected = client.get("/api/tasks").json()

    with TestClient(create_app(db_path)) as restarted:
        assert restarted.get(f"/api/tasks/{gone['id']}").status_code == 404
        assert restarted.get("/api/tasks").json() == expected
    assert expected["counts"] == {"pending": 1, "completed": 0, "total": 1}


def test_full_lifecycle_keeps_counts_exact(client: TestClient) -> None:
    task = _create(client, "Lifecycle")
    assert _counts(client) == {"pending": 1, "completed": 0, "total": 1}

    assert client.patch(f"/api/tasks/{task['id']}", json={"title": "Edited"}).status_code == 200
    assert _counts(client) == {"pending": 1, "completed": 0, "total": 1}

    assert client.patch(f"/api/tasks/{task['id']}/complete").status_code == 200
    assert _counts(client) == {"pending": 0, "completed": 1, "total": 1}

    res = client.patch(f"/api/tasks/{task['id']}/complete", json={"completed": False})
    assert res.status_code == 200
    assert _counts(client) == {"pending": 1, "completed": 0, "total": 1}

    assert client.delete(f"/api/tasks/{task['id']}").status_code == 204
    assert _counts(client) == {"pending": 0, "completed": 0, "total": 0}


def test_static_delete_controls_are_wired(client: TestClient) -> None:
    # Checks HTTP-served wiring; full UI behavior is tested via `npm test`.
    js = client.get("/static/app.js").text
    assert "innerHTML" not in js
    assert 'method: "DELETE"' in js
    assert "window.confirm(" in js
    assert js.index("window.confirm(") < js.index('method: "DELETE"')
    assert "pendingDeletes" in js
    assert 'setAttribute("aria-label", `Delete task: ${task.title}`)' in js
    css = client.get("/static/styles.css").text
    assert ".task-delete-btn" in css
