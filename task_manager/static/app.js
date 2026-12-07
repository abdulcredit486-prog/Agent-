"use strict";

const taskForm = document.getElementById("task-form");
const titleInput = document.getElementById("task-title");
const descriptionInput = document.getElementById("task-description");
const submitButton = document.getElementById("submit-btn");
const formError = document.getElementById("form-error");
const listError = document.getElementById("list-error") || formError;
const statusAnnouncement = document.getElementById("status-announcement");
const emptyState = document.getElementById("empty-state");
const taskList = document.getElementById("task-list");
const countTotal = document.getElementById("count-total");
const countPending = document.getElementById("count-pending");
const countCompleted = document.getElementById("count-completed");

function showFormError(message) {
  formError.textContent = message;
  formError.hidden = false;
}

function clearFormError() {
  formError.textContent = "";
  formError.hidden = true;
}

function showListError(message) {
  listError.textContent = message;
  listError.hidden = false;
}

function clearListError() {
  listError.textContent = "";
  listError.hidden = true;
}

function announceStatus(message) {
  if (!statusAnnouncement) {
    return;
  }
  statusAnnouncement.textContent = "";
  statusAnnouncement.textContent = message;
}

function formatTimestamp(isoString) {
  if (!isoString) {
    return "";
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return parsed.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const TITLE_MESSAGE = "Title is required (1-200 characters).";
const DESCRIPTION_MESSAGE = "Description must be 1000 characters or fewer.";
const GENERIC_VALIDATION_MESSAGE = "Please check your input and try again.";
const NOT_FOUND_MESSAGE = "That task no longer exists. The list has been refreshed.";
const NOT_FOUND_UNREFRESHED_MESSAGE =
  "That task no longer exists, and the list could not be refreshed.";

function codePointLength(text) {
  return Array.from(text).length;
}

function normalizeTextForInput(text) {
  return String(text ?? "").replace(/[\r\n]+/g, "");
}

function normalizeLineEndings(text) {
  return String(text ?? "").replace(/\r\n?/g, "\n");
}

function classifyValidationError(payload) {
  if (payload && Array.isArray(payload.detail) && payload.detail.length > 0) {
    const firstIssue = payload.detail[0] || {};
    const loc = Array.isArray(firstIssue.loc) ? firstIssue.loc : [];
    if (loc.includes("title")) {
      return { message: TITLE_MESSAGE, field: titleInput };
    }
    if (loc.includes("description")) {
      return { message: DESCRIPTION_MESSAGE, field: descriptionInput };
    }
  }
  return { message: GENERIC_VALIDATION_MESSAGE, field: titleInput };
}

// Task ids with a completion PATCH in flight. Survives row re-renders.
const pendingToggles = new Set();
// Task ids with a DELETE in flight. Survives row re-renders.
const pendingDeletes = new Set();

// A row is busy while a toggle or a delete is in flight for its task.
function isRowBusy(taskId) {
  return pendingToggles.has(taskId) || pendingDeletes.has(taskId);
}

function findRow(taskId) {
  return taskList.querySelector(`.task-item[data-task-id="${taskId}"]`);
}

function setRowControlsDisabled(row, disabled) {
  if (!row) {
    return;
  }
  for (const selector of [".task-toggle", ".task-edit-btn", ".task-delete-btn"]) {
    const control = row.querySelector(selector);
    if (control) {
      control.disabled = disabled;
    }
  }
}

async function handleNotFoundTask(taskId, { hadFocus = false, focusAfter = null } = {}) {
  invalidatePendingLoads();
  const row = findRow(taskId);
  if (row) {
    row.remove();
  }
  emptyState.hidden = taskList.children.length > 0;
  const refreshed = await loadTasks({ preserveError: true });
  showListError(refreshed ? NOT_FOUND_MESSAGE : NOT_FOUND_UNREFRESHED_MESSAGE);
  if (hadFocus && !activeEdit && document.activeElement === document.body && focusAfter) {
    focusAfter();
  }
}

async function handleFailedRowMutation(taskId, selector, errorMessage, hadFocus) {
  showListError(errorMessage);
  await loadTasks({ preserveError: true });
  if (hadFocus && !activeEdit && document.activeElement === document.body) {
    const refreshed = findRow(taskId)?.querySelector(selector);
    if (refreshed && !refreshed.disabled) {
      refreshed.focus();
    }
  }
}

async function deleteTask(task) {
  if (isRowBusy(task.id)) {
    return;
  }
  const hadFocus = findRow(task.id)?.contains(document.activeElement) ?? false;
  const confirmed = window.confirm(
    `Delete task "${task.title}"? This permanently deletes the task and cannot be undone.`,
  );
  if (!confirmed) {
    return;
  }
  // The dialog blocks the page, so the list may have changed meanwhile.
  if (isRowBusy(task.id)) {
    return;
  }

  pendingDeletes.add(task.id);
  setRowControlsDisabled(findRow(task.id), true);
  let succeeded = false;
  let notFound = false;
  let failureMessage = null;
  try {
    const response = await fetch(`/api/tasks/${task.id}`, { method: "DELETE" });
    if (response.status === 404) {
      notFound = true;
    } else if (!response.ok) {
      failureMessage = "Could not delete task. Please try again.";
    } else {
      succeeded = true;
    }
  } catch {
    failureMessage = "Network error while deleting task. Please try again.";
  } finally {
    pendingDeletes.delete(task.id);
    setRowControlsDisabled(findRow(task.id), isRowBusy(task.id));
  }

  if (notFound) {
    await handleNotFoundTask(task.id, {
      hadFocus,
      focusAfter: () => titleInput.focus(),
    });
    return;
  }

  if (succeeded) {
    invalidatePendingLoads();
    const row = findRow(task.id);
    if (row) {
      row.remove();
    }
    emptyState.hidden = taskList.children.length > 0;
    clearListError();
    announceStatus("Task deleted.");
    await loadTasks({ preserveError: true });
    if (!activeEdit && document.activeElement === document.body) {
      titleInput.focus();
    }
    return;
  }

  await handleFailedRowMutation(
    task.id,
    ".task-delete-btn",
    failureMessage || "Could not delete task. Please try again.",
    hadFocus,
  );
}

async function toggleTaskCompletion(task, toggle) {
  if (pendingToggles.has(task.id) || isRowBusy(task.id) || toggle.disabled) {
    toggle.checked = Boolean(task.completed);
    return;
  }

  const hadFocus = document.activeElement === toggle;
  const targetCompleted = toggle.checked;
  pendingToggles.add(task.id);
  setRowControlsDisabled(findRow(task.id), true);
  let updated = null;
  let notFound = false;
  let succeeded = false;
  let failureMessage = null;
  try {
    const response = await fetch(`/api/tasks/${task.id}/complete`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ completed: targetCompleted }),
    });

    if (response.status === 404) {
      notFound = true;
    } else if (!response.ok) {
      failureMessage = "Could not update task status. Please try again.";
    } else {
      succeeded = true;
      try {
        updated = await response.json();
      } catch {
        updated = null;
      }
    }
  } catch {
    failureMessage = "Network error while updating task status. Please try again.";
  } finally {
    pendingToggles.delete(task.id);
    setRowControlsDisabled(findRow(task.id), isRowBusy(task.id));
  }

  if (notFound) {
    await handleNotFoundTask(task.id, {
      hadFocus,
      focusAfter: () => titleInput.focus(),
    });
    return;
  }

  if (!succeeded) {
    const liveToggle = findRow(task.id)?.querySelector(".task-toggle");
    if (liveToggle) {
      liveToggle.checked = Boolean(task.completed);
    }
    await handleFailedRowMutation(
      task.id,
      ".task-toggle",
      failureMessage || "Could not update task status. Please try again.",
      hadFocus,
    );
    return;
  }

  invalidatePendingLoads();
  clearListError();
  announceStatus(targetCompleted ? "Task marked completed." : "Task marked pending.");
  const liveRow = findRow(task.id);
  const row = createTaskElement(updated || { ...task, completed: targetCompleted });
  if (liveRow) {
    liveRow.replaceWith(row);
  }
  const rowToggle = row.querySelector(".task-toggle");
  if (hadFocus && rowToggle && !activeEdit && document.activeElement === document.body) {
    rowToggle.focus();
  }
  await loadTasks({ preserveError: true });
  if (
    hadFocus &&
    !activeEdit &&
    !isRowBusy(task.id) &&
    (document.activeElement === document.body || document.activeElement === rowToggle)
  ) {
    const refreshedToggle = findRow(task.id)?.querySelector(".task-toggle");
    if (refreshedToggle && !refreshedToggle.disabled) {
      refreshedToggle.focus();
    }
  }
}

function createTaskElement(task) {
  const item = document.createElement("li");
  item.className = "task-item";
  item.dataset.taskId = String(task.id);
  if (task.completed) {
    item.classList.add("completed");
  }

  const header = document.createElement("div");
  header.className = "task-item-header";

  const heading = document.createElement("div");
  heading.className = "task-heading";

  const toggle = document.createElement("input");
  toggle.type = "checkbox";
  toggle.className = "task-toggle";
  toggle.checked = Boolean(task.completed);
  toggle.setAttribute("aria-label", `Mark complete: ${task.title}`);
  toggle.disabled = isRowBusy(task.id);
  heading.appendChild(toggle);

  const titleEl = document.createElement("h3");
  titleEl.className = "task-title";
  titleEl.textContent = task.title;
  heading.appendChild(titleEl);

  header.appendChild(heading);

  const statusBadge = document.createElement("span");
  statusBadge.className = task.completed
    ? "task-status task-status-completed"
    : "task-status task-status-pending";
  statusBadge.textContent = task.completed ? "Completed" : "Pending";
  header.appendChild(statusBadge);

  item.appendChild(header);

  if (task.description) {
    const descEl = document.createElement("p");
    descEl.className = "task-description";
    descEl.textContent = task.description;
    item.appendChild(descEl);
  }

  const metaEl = document.createElement("div");
  metaEl.className = "task-meta";

  const timeEl = document.createElement("time");
  timeEl.className = "task-time";
  timeEl.dateTime = task.created_at;
  timeEl.textContent = `Created ${formatTimestamp(task.created_at)}`;
  metaEl.appendChild(timeEl);

  item.appendChild(metaEl);

  const actions = document.createElement("div");
  actions.className = "task-actions";

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "btn-secondary task-edit-btn";
  editButton.textContent = "Edit";
  editButton.setAttribute("aria-label", `Edit task: ${task.title}`);
  editButton.disabled = isRowBusy(task.id);
  editButton.addEventListener("click", () => startEdit(item, task));
  actions.appendChild(editButton);

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "btn-secondary task-delete-btn";
  deleteButton.textContent = "Delete";
  deleteButton.setAttribute("aria-label", `Delete task: ${task.title}`);
  deleteButton.disabled = isRowBusy(task.id);
  deleteButton.addEventListener("click", () => deleteTask(task));
  actions.appendChild(deleteButton);

  toggle.addEventListener("change", () => toggleTaskCompletion(task, toggle));

  item.appendChild(actions);
  return item;
}

// Only one row is in edit mode at a time. Edit state lives in the DOM only.
// `renderTasks` keeps the edited row's node (and its unsaved text) when that
// task is still in the list, and clears the edit when it is gone.
// `activeEdit.saving` is true while a PATCH is pending.
let activeEdit = null;

function cancelEdit() {
  if (!activeEdit || activeEdit.saving) {
    return;
  }
  const { item, task } = activeEdit;
  activeEdit = null;
  const row = createTaskElement(task);
  item.replaceWith(row);
  row.querySelector(".task-edit-btn").focus();
}

function startEdit(item, task) {
  if ((activeEdit && activeEdit.saving) || isRowBusy(task.id)) {
    return;
  }
  cancelEdit();

  const form = document.createElement("form");
  form.className = "task-edit-form";
  form.noValidate = true;

  const titleField = document.createElement("div");
  titleField.className = "form-field";
  const titleLabel = document.createElement("label");
  titleLabel.htmlFor = `edit-title-${task.id}`;
  titleLabel.textContent = "Title";
  const titleEdit = document.createElement("input");
  titleEdit.type = "text";
  titleEdit.id = `edit-title-${task.id}`;
  titleEdit.autocomplete = "off";
  titleEdit.value = task.title;
  titleField.append(titleLabel, titleEdit);

  const descField = document.createElement("div");
  descField.className = "form-field";
  const descLabel = document.createElement("label");
  descLabel.htmlFor = `edit-description-${task.id}`;
  descLabel.textContent = "Description";
  const descEdit = document.createElement("textarea");
  descEdit.id = `edit-description-${task.id}`;
  descEdit.rows = 3;
  descEdit.value = task.description;
  descField.append(descLabel, descEdit);

  const errorEl = document.createElement("div");
  errorEl.className = "error-banner task-edit-error";
  errorEl.setAttribute("role", "alert");
  errorEl.hidden = true;

  const actions = document.createElement("div");
  actions.className = "task-actions";
  const saveButton = document.createElement("button");
  saveButton.type = "submit";
  saveButton.className = "btn-primary task-save-btn";
  saveButton.textContent = "Save";
  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.className = "btn-secondary task-cancel-btn";
  cancelButton.textContent = "Cancel";
  cancelButton.addEventListener("click", cancelEdit);
  actions.append(saveButton, cancelButton);

  form.append(titleField, descField, errorEl, actions);

  const showEditError = (message, field) => {
    errorEl.textContent = message;
    errorEl.hidden = false;
    field.focus();
  };

  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && (!activeEdit || !activeEdit.saving)) {
      event.preventDefault();
      cancelEdit();
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.textContent = "";
    errorEl.hidden = true;

    const edit = activeEdit;
    if (!edit || edit.item !== item || edit.saving) {
      return;
    }
    const currentTask = edit.task;

    const trimmedTitle = titleEdit.value.trim();
    const description = descEdit.value;
    const titleLength = codePointLength(trimmedTitle);
    if (titleLength === 0 || titleLength > 200) {
      showEditError(TITLE_MESSAGE, titleEdit);
      return;
    }
    if (codePointLength(description) > 1000) {
      showEditError(DESCRIPTION_MESSAGE, descEdit);
      return;
    }

    const changes = {};
    if (trimmedTitle !== normalizeTextForInput(currentTask.title)) {
      changes.title = trimmedTitle;
    }
    if (normalizeLineEndings(description) !== normalizeLineEndings(currentTask.description)) {
      changes.description = description;
    }
    if (Object.keys(changes).length === 0) {
      cancelEdit();
      return;
    }

    const shouldRestoreFocus =
      item.contains(document.activeElement) || document.activeElement === document.body;

    edit.saving = true;
    titleEdit.disabled = true;
    descEdit.disabled = true;
    saveButton.disabled = true;
    cancelButton.disabled = true;
    let saved = null;
    let notFound = false;
    try {
      const response = await fetch(`/api/tasks/${currentTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });

      if (response.status === 422) {
        let errPayload = null;
        try {
          errPayload = await response.json();
        } catch {
          errPayload = null;
        }
        const { message, field } = classifyValidationError(errPayload);
        showEditError(message, field === descriptionInput ? descEdit : titleEdit);
        return;
      }

      if (response.status === 404) {
        notFound = true;
      } else if (!response.ok) {
        showEditError("Could not save changes. Please try again.", titleEdit);
        return;
      } else {
        try {
          saved = await response.json();
        } catch {
          saved = null;
        }
      }
    } catch {
      showEditError("Network error while saving. Please try again.", titleEdit);
      return;
    } finally {
      edit.saving = false;
      titleEdit.disabled = false;
      descEdit.disabled = false;
      saveButton.disabled = false;
      cancelButton.disabled = false;
    }

    // The PATCH is settled; a refresh problem below is never a save failure.
    if (activeEdit === edit) {
      activeEdit = null;
    }
    if (notFound) {
      await handleNotFoundTask(currentTask.id, {
        hadFocus: shouldRestoreFocus,
        focusAfter: () => titleInput.focus(),
      });
      return;
    }

    invalidatePendingLoads();
    clearListError();
    announceStatus("Task updated.");
    const row = createTaskElement(saved || { ...currentTask, ...changes });
    item.replaceWith(row);
    const immediateEditBtn = row.querySelector(".task-edit-btn");
    if (shouldRestoreFocus && immediateEditBtn) {
      immediateEditBtn.focus();
    }
    const hadFocusOnRow =
      shouldRestoreFocus || document.activeElement === immediateEditBtn;
    await loadTasks({ preserveError: true });
    if (
      hadFocusOnRow &&
      !activeEdit &&
      !isRowBusy(currentTask.id) &&
      (document.activeElement === document.body ||
        document.activeElement === immediateEditBtn)
    ) {
      findRow(currentTask.id)?.querySelector(".task-edit-btn")?.focus();
    }
  });

  item.replaceChildren(form);
  activeEdit = { item, task, saving: false };
  titleEdit.focus();
}

function renderTasks(tasks) {
  const kept = activeEdit;
  const focusedEditEl =
    kept && kept.item.contains(document.activeElement) ? document.activeElement : null;
  taskList.replaceChildren();
  if (!Array.isArray(tasks) || tasks.length === 0) {
    activeEdit = null;
    emptyState.hidden = false;
    return;
  }

  emptyState.hidden = true;
  const fragment = document.createDocumentFragment();
  let keptFound = false;
  for (const task of tasks) {
    if (kept && kept.task.id === task.id) {
      kept.task = task;
      kept.item.classList.toggle("completed", Boolean(task.completed));
      fragment.appendChild(kept.item);
      keptFound = true;
    } else {
      fragment.appendChild(createTaskElement(task));
    }
  }
  if (kept && !keptFound) {
    activeEdit = null;
  }
  taskList.appendChild(fragment);
  if (focusedEditEl && keptFound && kept.item.contains(focusedEditEl)) {
    focusedEditEl.focus();
  }
}

const UNKNOWN_COUNT = "\u2013";

// Counts always come from the server (AD-3); the client never does arithmetic.
// A missing or malformed count is shown as unknown, never as a fake zero.
function renderCounts(counts) {
  const safeCounts = counts || {};
  const show = (element, value) => {
    element.textContent = Number.isInteger(value) ? String(value) : UNKNOWN_COUNT;
  };
  show(countTotal, safeCounts.total);
  show(countPending, safeCounts.pending);
  show(countCompleted, safeCounts.completed);
}

let nextLoadId = 0;
let lastAppliedLoadId = 0;
let minValidLoadId = 0;

function invalidatePendingLoads() {
  minValidLoadId = nextLoadId;
}

// Only a load newer than both the last applied load and any settled mutation
// may change the page, so a slow older response can neither overwrite fresher
// data nor show a stale error.
async function loadTasks({ preserveError = false } = {}) {
  const loadId = ++nextLoadId;
  const failLoad = (message) => {
    if (loadId > lastAppliedLoadId && loadId > minValidLoadId) {
      showListError(message);
      renderCounts(null);
    }
  };
  try {
    const response = await fetch("/api/tasks");
    if (!response.ok) {
      failLoad("Unable to load tasks. Please refresh the page.");
      return false;
    }
    const data = await response.json();
    if (loadId < lastAppliedLoadId) {
      return true;
    }
    if (loadId <= minValidLoadId) {
      return false;
    }
    lastAppliedLoadId = loadId;
    if (!preserveError) {
      clearListError();
    }
    renderTasks(data.tasks || []);
    renderCounts(data.counts);
    return true;
  } catch {
    failLoad("Unable to reach the server to load tasks.");
    return false;
  }
}

async function handleFormSubmit(event) {
  event.preventDefault();
  clearFormError();

  const trimmedTitle = titleInput.value.trim();
  const description = descriptionInput.value;

  const titleLength = codePointLength(trimmedTitle);
  if (titleLength === 0 || titleLength > 200) {
    showFormError(TITLE_MESSAGE);
    titleInput.focus();
    return;
  }

  if (codePointLength(description) > 1000) {
    showFormError(DESCRIPTION_MESSAGE);
    descriptionInput.focus();
    return;
  }

  submitButton.disabled = true;
  try {
    const response = await fetch("/api/tasks", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: trimmedTitle,
        description,
      }),
    });

    if (response.status === 422) {
      let errPayload = null;
      try {
        errPayload = await response.json();
      } catch {
        errPayload = null;
      }
      const { message, field } = classifyValidationError(errPayload);
      showFormError(message);
      field.focus();
      return;
    }

    if (!response.ok) {
      showFormError("Could not create task. Please try again.");
      return;
    }

    const created = await response.json().catch(() => null);
    invalidatePendingLoads();
    taskForm.reset();
    const refreshed = await loadTasks();
    if (!refreshed) {
      if (created && !findRow(created.id)) {
        taskList.prepend(createTaskElement(created));
        emptyState.hidden = true;
      }
      showListError(
        "Task saved, but unable to refresh the task list and counts. Please refresh the page.",
      );
    }
  } catch {
    showFormError("Network error while creating task. Please try again.");
  } finally {
    submitButton.disabled = false;
  }
}

taskForm.addEventListener("submit", handleFormSubmit);
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => loadTasks());
} else {
  loadTasks();
}
