import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDomEnvironment, deferred, jsonResponse } from "./dom_harness.mjs";

function makeTask(id, title, { description = "", completed = false } = {}) {
  return {
    id,
    title,
    description,
    completed,
    created_at: "2026-12-04T10:00:00Z",
    updated_at: "2026-12-04T10:00:00Z",
    completed_at: completed ? "2026-12-04T10:05:00Z" : null,
  };
}

function summarize(tasks) {
  const completed = tasks.filter((t) => t.completed).length;
  return {
    pending: tasks.length - completed,
    completed,
    total: tasks.length,
  };
}

function createFakeServer(initialTasks = []) {
  let nextId =
    initialTasks.reduce((max, t) => Math.max(max, t.id), 0) + 1;
  let tasks = initialTasks.map((t) => ({ ...t }));
  const requests = [];

  const fetch = async (url, init = {}) => {
    const method = (init.method || "GET").toUpperCase();
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ method, url, body });

    if (method === "GET" && url === "/api/tasks") {
      return jsonResponse(200, { tasks: tasks.map((t) => ({ ...t })), counts: summarize(tasks) });
    }

    if (method === "POST" && url === "/api/tasks") {
      const task = makeTask(nextId++, body.title, { description: body.description || "" });
      tasks = [task, ...tasks];
      return jsonResponse(201, { ...task });
    }

    const completeMatch = url.match(/^\/api\/tasks\/(\d+)\/complete$/);
    if (method === "PATCH" && completeMatch) {
      const id = Number(completeMatch[1]);
      const found = tasks.find((t) => t.id === id);
      if (!found) {
        return jsonResponse(404, { detail: "Task not found" });
      }
      found.completed = body && "completed" in body ? Boolean(body.completed) : true;
      found.completed_at = found.completed ? "2026-12-04T11:00:00Z" : null;
      found.updated_at = "2026-12-04T11:00:00Z";
      return jsonResponse(200, { ...found });
    }

    const itemMatch = url.match(/^\/api\/tasks\/(\d+)$/);
    if (method === "PATCH" && itemMatch) {
      const id = Number(itemMatch[1]);
      const found = tasks.find((t) => t.id === id);
      if (!found) {
        return jsonResponse(404, { detail: "Task not found" });
      }
      if ("title" in body) found.title = body.title;
      if ("description" in body) found.description = body.description;
      if ("completed" in body) found.completed = body.completed;
      found.updated_at = "2026-12-04T11:00:00Z";
      return jsonResponse(200, { ...found });
    }

    if (method === "DELETE" && itemMatch) {
      const id = Number(itemMatch[1]);
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx === -1) {
        return jsonResponse(404, { detail: "Task not found" });
      }
      tasks.splice(idx, 1);
      return { status: 204, ok: true, async json() { return null; } };
    }

    throw new Error(`Unexpected request: ${method} ${url}`);
  };

  return {
    fetch,
    requests,
    getTasks: () => tasks,
    setTasks: (next) => {
      tasks = next;
    },
  };
}

describe("Mini Task Manager UI (app.js)", () => {
  it("renders empty state and zero counts on initial load", async () => {
    const server = createFakeServer([]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    assert.equal(env.elements["empty-state"].hidden, false);
    assert.equal(env.elements["task-list"].children.length, 0);
    assert.equal(env.elements["count-total"].textContent, "0");
    assert.equal(env.elements["count-pending"].textContent, "0");
    assert.equal(env.elements["count-completed"].textContent, "0");
  });

  it("shows list error and unknown counts on load failure, and clears on recovery", async () => {
    const env = createDomEnvironment({
      fetchImpl: async () => jsonResponse(500, { detail: "boom" }),
    });
    await env.flush();

    assert.equal(env.elements["list-error"].hidden, false);
    assert.match(env.elements["list-error"].textContent, /Unable to load tasks/);
    assert.equal(env.elements["count-total"].textContent, "\u2013");
    assert.equal(env.elements["count-pending"].textContent, "\u2013");
    assert.equal(env.elements["count-completed"].textContent, "\u2013");
    assert.equal(env.elements["form-error"].hidden, true);

    const server = createFakeServer([makeTask(1, "Recovered")]);
    env.setFetch(server.fetch);
    env.elements["task-title"].value = "Second";
    await env.elements["task-form"].dispatchEvent("submit");
    await env.flush();

    assert.equal(env.elements["list-error"].hidden, true);
    assert.equal(env.elements["count-total"].textContent, "2");
  });

  it("renders hostile task text safely with textContent and keeps counts accurate", async () => {
    const server = createFakeServer([
      makeTask(1, "Done", { completed: true }),
      makeTask(2, '<img src=x onerror="alert(1)">', { description: "<script>bad()</script>" }),
    ]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    assert.equal(env.elements["empty-state"].hidden, true);
    assert.equal(env.elements["count-total"].textContent, "2");
    assert.equal(env.elements["count-pending"].textContent, "1");
    assert.equal(env.elements["count-completed"].textContent, "1");

    const titles = env.elements["task-list"]
      .querySelectorAll(".task-title")
      .map((el) => el.textContent);
    assert.deepEqual(titles, ["Done", '<img src=x onerror="alert(1)">']);
  });

  it("validates create input by code points and handles server 422 field focus", async () => {
    const server = createFakeServer([]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    // Blank title blocked client-side
    env.elements["task-title"].value = "   ";
    await env.elements["task-form"].dispatchEvent("submit");
    assert.equal(env.elements["form-error"].hidden, false);
    assert.equal(env.document.activeElement, env.elements["task-title"]);
    assert.equal(server.requests.filter((r) => r.method === "POST").length, 0);

    // 200 emoji (400 UTF-16 code units) are accepted; 201 rejected
    env.elements["task-title"].value = "\u{1F600}".repeat(201);
    await env.elements["task-form"].dispatchEvent("submit");
    assert.equal(env.elements["form-error"].hidden, false);
    assert.equal(server.requests.filter((r) => r.method === "POST").length, 0);

    env.elements["task-title"].value = "\u{1F600}".repeat(200);
    await env.elements["task-form"].dispatchEvent("submit");
    await env.flush();
    assert.equal(server.requests.filter((r) => r.method === "POST").length, 1);

    // Server 422 on description focuses description field
    env.setFetch(async (url, init) => {
      if ((init?.method || "GET") === "POST") {
        return jsonResponse(422, { detail: [{ loc: ["body", "description"], msg: "too long" }] });
      }
      return server.fetch(url, init);
    });
    env.elements["task-title"].value = "Valid";
    env.elements["task-description"].value = "ok";
    await env.elements["task-form"].dispatchEvent("submit");
    assert.equal(env.elements["form-error"].hidden, false);
    assert.equal(env.document.activeElement, env.elements["task-description"]);
  });

  it("handles create 201 followed by a failing list reload cleanly", async () => {
    const server = createFakeServer([]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    let postDone = false;
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "POST") {
        postDone = true;
        return server.fetch(url, init);
      }
      if (postDone && (init.method || "GET") === "GET") {
        return jsonResponse(503, { detail: "db busy" });
      }
      return server.fetch(url, init);
    });

    env.elements["task-title"].value = "Saved offline reload";
    await env.elements["task-form"].dispatchEvent("submit");
    await env.flush();

    assert.equal(env.elements["task-title"].value, "");
    assert.equal(env.elements["empty-state"].hidden, true);
    assert.equal(env.elements["task-list"].children.length, 1);
    assert.equal(
      env.elements["task-list"].querySelector(".task-title").textContent,
      "Saved offline reload",
    );
    assert.equal(env.elements["count-total"].textContent, "\u2013");
    assert.match(env.elements["list-error"].textContent, /Task saved, but unable to refresh/);
  });

  it("supports inline edit, partial PATCH, CR/LF normalization, Escape cancel, and post-save focus", async () => {
    const task = makeTask(1, "Original", { description: "Line 1\r\nLine 2" });
    const server = createFakeServer([task]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    const row = env.elements["task-list"].querySelector('.task-item[data-task-id="1"]');
    await row.querySelector(".task-edit-btn").dispatchEvent("click");

    const titleEdit = row.querySelector("#edit-title-1");
    const descEdit = row.querySelector("#edit-description-1");
    assert.equal(env.document.activeElement, titleEdit);

    // Simulate HTML textarea normalizing CRLF -> LF while editing only title
    titleEdit.value = "Updated Title";
    descEdit.value = "Line 1\nLine 2";
    const editForm = row.querySelector(".task-edit-form");
    editForm.querySelector(".task-save-btn").focus();
    await editForm.dispatchEvent("submit");
    await env.flush();

    const patchReq = server.requests.find((r) => r.method === "PATCH");
    assert.deepEqual(patchReq.body, { title: "Updated Title" });
    assert.equal(env.elements["status-announcement"].textContent, "Task updated.");

    // Focus must land on the live refreshed row's Edit button after reload!
    const refreshedEditBtn = env.elements["task-list"].querySelector(
      '.task-item[data-task-id="1"] .task-edit-btn',
    );
    assert.equal(env.document.activeElement, refreshedEditBtn);

    // Escape cancels edit without PATCH
    await refreshedEditBtn.dispatchEvent("click");
    const editForm2 = row.querySelector(".task-edit-form");
    row.querySelector("#edit-title-1").value = "Changed";
    await editForm2.dispatchEvent("keydown", { key: "Escape" });
    assert.equal(server.requests.filter((r) => r.method === "PATCH").length, 1);
    assert.equal(
      env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-title').textContent,
      "Updated Title",
    );
  });

  it("preserves unsaved edit text and input focus across background list reloads", async () => {
    const server = createFakeServer([makeTask(1, "Task 1"), makeTask(2, "Task 2")]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    const editBtn = env.elements["task-list"].querySelector(
      '.task-item[data-task-id="1"] .task-edit-btn',
    );
    await editBtn.dispatchEvent("click");
    const titleEdit = env.elements["task-list"].querySelector("#edit-title-1");
    titleEdit.value = "Unsaved Draft";
    titleEdit.focus();

    // Trigger another load via creating Task 3
    env.elements["task-title"].value = "Task 3";
    await env.elements["task-form"].dispatchEvent("submit");
    await env.flush();

    assert.equal(env.elements["task-list"].children.length, 3);
    assert.equal(env.elements["task-list"].querySelector("#edit-title-1").value, "Unsaved Draft");
    assert.equal(env.document.activeElement, titleEdit);
  });

  it("handles toggle completion, live-node re-enable across concurrent reload, and failure rollback", async () => {
    const server = createFakeServer([makeTask(1, "Toggle me")]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    const toggleGate = deferred();
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "PATCH" && url.endsWith("/complete")) {
        await toggleGate.promise;
      }
      return server.fetch(url, init);
    });

    const toggle = env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-toggle');
    toggle.focus();
    toggle.checked = true;
    const togglePromise = toggle.dispatchEvent("change");
    await env.flush();

    // While toggle is in flight, create a new task so renderTasks rebuilds row 1
    env.elements["task-title"].value = "Concurrent";
    await env.elements["task-form"].dispatchEvent("submit");
    await env.flush();

    // Newly rendered row 1 controls must still be disabled while toggle is pending
    const rebuiltToggle = env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-toggle');
    assert.equal(rebuiltToggle.disabled, true);

    toggleGate.resolve();
    await togglePromise;
    await env.flush();

    // Live row 1 must be re-enabled and completed after toggle settles!
    const liveRow = env.elements["task-list"].querySelector('.task-item[data-task-id="1"]');
    assert.equal(liveRow.querySelector(".task-toggle").disabled, false);
    assert.equal(liveRow.querySelector(".task-toggle").checked, true);
    assert.equal(env.elements["count-completed"].textContent, "1");
    assert.equal(env.elements["status-announcement"].textContent, "Task marked completed.");

    // Failure rollback preserves #list-error across resync and leaves #form-error untouched
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "PATCH") {
        return jsonResponse(500, { detail: "err" });
      }
      return server.fetch(url, init);
    });
    const liveToggle = liveRow.querySelector(".task-toggle");
    liveToggle.checked = false;
    await liveToggle.dispatchEvent("change");
    await env.flush();

    assert.equal(env.elements["list-error"].hidden, false);
    assert.match(env.elements["list-error"].textContent, /Could not update task status/);
    assert.equal(env.elements["form-error"].hidden, true);
    assert.equal(
      env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-toggle').checked,
      true,
    );
  });

  it("gates delete behind confirm, protects active edit focus, and handles 404 + failed reload", async () => {
    const server = createFakeServer([makeTask(1, "Keep"), makeTask(2, "Delete Me")]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    // Cancel confirm sends nothing
    let confirmedPrompt = null;
    env.setConfirm((msg) => {
      confirmedPrompt = msg;
      return false;
    });
    const delBtn2 = env.elements["task-list"].querySelector('.task-item[data-task-id="2"] .task-delete-btn');
    await delBtn2.dispatchEvent("click");
    assert.match(confirmedPrompt, /Delete Me/);
    assert.equal(server.requests.filter((r) => r.method === "DELETE").length, 0);

    // Confirm while row 1 is editing keeps row 1 edit focus intact
    await env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-edit-btn').dispatchEvent("click");
    const editInput1 = env.elements["task-list"].querySelector("#edit-title-1");
    editInput1.value = "Still editing";
    editInput1.focus();

    env.setConfirm(() => true);
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="2"] .task-delete-btn')
      .dispatchEvent("click");
    await env.flush();

    assert.equal(server.requests.filter((r) => r.method === "DELETE").length, 1);
    assert.equal(env.elements["task-list"].querySelector('.task-item[data-task-id="2"]'), null);
    assert.equal(env.elements["task-list"].querySelector("#edit-title-1").value, "Still editing");
    assert.equal(env.document.activeElement, editInput1);
    assert.equal(env.elements["status-announcement"].textContent, "Task deleted.");

    // Finish edit, then 404 delete when follow-up reload fails shows truthful 404+refresh-failed banner
    await env.elements["task-list"].querySelector(".task-cancel-btn").dispatchEvent("click");
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "DELETE") {
        return jsonResponse(404, { detail: "Task not found" });
      }
      return jsonResponse(500, { detail: "reload failed" });
    });
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-delete-btn')
      .dispatchEvent("click");
    await env.flush();

    assert.equal(env.elements["empty-state"].hidden, false);
    assert.match(
      env.elements["list-error"].textContent,
      /no longer exists, and the list could not be refreshed/,
    );
  });

  it("drops stale pre-mutation GET responses so deleted tasks never reappear", async () => {
    const server = createFakeServer([makeTask(1, "Doomed"), makeTask(2, "Survives")]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    // Start a slow background GET before the delete settles
    const staleGetGate = deferred();
    let getCount = 0;
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "GET") {
        getCount += 1;
        if (getCount === 1) {
          await staleGetGate.promise;
          return jsonResponse(200, {
            tasks: [makeTask(1, "Doomed"), makeTask(2, "Survives")],
            counts: { pending: 2, completed: 0, total: 2 },
          });
        }
      }
      return server.fetch(url, init);
    });

    // Trigger an older load (via a failed edit/resync or direct create? Simulate a slow edit reload)
    const editBtn2 = env.elements["task-list"].querySelector('.task-item[data-task-id="2"] .task-edit-btn');
    await editBtn2.dispatchEvent("click");
    env.elements["task-list"].querySelector("#edit-title-2").value = "Survives!";
    const savePromise = env.elements["task-list"].querySelector(".task-edit-form").dispatchEvent("submit");
    await env.flush();

    // Now delete task 1 while that older GET (getCount === 1) is still in flight
    env.setConfirm(() => true);
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-delete-btn')
      .dispatchEvent("click");
    await env.flush();

    // Now resolve the stale pre-delete GET containing task 1
    staleGetGate.resolve();
    await savePromise;
    await env.flush();

    assert.equal(env.elements["task-list"].querySelector('.task-item[data-task-id="1"]'), null);
    assert.equal(env.elements["count-total"].textContent, "1");
  });

  it("blocks concurrent row edits while saving, handles no-change save, and handles edit 404", async () => {
    const server = createFakeServer([makeTask(1, "Alpha"), makeTask(2, "Beta")]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    // No-change save acts as Cancel without PATCH
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-edit-btn')
      .dispatchEvent("click");
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-edit-form')
      .dispatchEvent("submit");
    assert.equal(server.requests.filter((r) => r.method === "PATCH").length, 0);

    // Edit save locks inputs and blocks starting edit on row 2 while PATCH is in flight
    const patchGate = deferred();
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "PATCH") {
        await patchGate.promise;
      }
      return server.fetch(url, init);
    });
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-edit-btn')
      .dispatchEvent("click");
    const titleInput1 = env.elements["task-list"].querySelector("#edit-title-1");
    const descInput1 = env.elements["task-list"].querySelector("#edit-description-1");
    titleInput1.value = "Alpha Updated";
    const submitPromise = env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-edit-form')
      .dispatchEvent("submit");
    await env.flush();

    assert.equal(titleInput1.disabled, true);
    assert.equal(descInput1.disabled, true);
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="2"] .task-edit-btn')
      .dispatchEvent("click");
    assert.equal(env.elements["task-list"].querySelector("#edit-title-2"), null);

    patchGate.resolve();
    await submitPromise;
    await env.flush();
    assert.equal(
      env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-title').textContent,
      "Alpha Updated",
    );

    // 404 on edit save removes row, refreshes list, and shows refreshed NOT_FOUND_MESSAGE
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "PATCH") {
        return jsonResponse(404, { detail: "Task not found" });
      }
      return server.fetch(url, init);
    });
    server.setTasks([makeTask(2, "Beta")]);
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-edit-btn')
      .dispatchEvent("click");
    env.elements["task-list"].querySelector("#edit-title-1").value = "Ghost";
    await env.elements["task-list"]
      .querySelector('.task-item[data-task-id="1"] .task-edit-form')
      .dispatchEvent("submit");
    await env.flush();

    assert.equal(env.elements["task-list"].querySelector('.task-item[data-task-id="1"]'), null);
    assert.equal(env.elements["list-error"].textContent, "That task no longer exists. The list has been refreshed.");
  });

  it("disables controls during delete, recovers on delete failure, and focuses title on last delete", async () => {
    const server = createFakeServer([makeTask(1, "Solo")]);
    const env = createDomEnvironment({ fetchImpl: server.fetch });
    await env.flush();

    // Failing DELETE keeps row, re-enables controls, and retains #list-error after resync
    env.setFetch(async (url, init = {}) => {
      if ((init.method || "GET") === "DELETE") {
        return jsonResponse(503, { detail: "busy" });
      }
      return server.fetch(url, init);
    });
    env.setConfirm(() => true);
    const soloDeleteBtn = env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-delete-btn');
    soloDeleteBtn.focus();
    await soloDeleteBtn.dispatchEvent("click");
    await env.flush();

    assert.equal(env.elements["list-error"].hidden, false);
    assert.match(env.elements["list-error"].textContent, /Could not delete task/);
    const recoveredDeleteBtn = env.elements["task-list"].querySelector('.task-item[data-task-id="1"] .task-delete-btn');
    assert.equal(recoveredDeleteBtn.disabled, false);

    // Succeeding delete on the last task clears error, shows empty state, and focuses title input
    env.setFetch(server.fetch);
    recoveredDeleteBtn.focus();
    await recoveredDeleteBtn.dispatchEvent("click");
    await env.flush();

    assert.equal(env.elements["list-error"].hidden, true);
    assert.equal(env.elements["empty-state"].hidden, false);
    assert.equal(env.elements["count-total"].textContent, "0");
    assert.equal(env.document.activeElement, env.elements["task-title"]);
  });
});
