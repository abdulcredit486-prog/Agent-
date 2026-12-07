import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../..");
const INDEX_HTML_PATH = path.join(REPO_ROOT, "task_manager/static/index.html");
const APP_JS_PATH = path.join(REPO_ROOT, "task_manager/static/app.js");

const REQUIRED_HTML_IDS = [
  "task-summary",
  "count-total",
  "count-pending",
  "count-completed",
  "task-form",
  "task-title",
  "task-description",
  "form-error",
  "submit-btn",
  "list-error",
  "status-announcement",
  "empty-state",
  "task-list",
];

function createClassList(element) {
  const tokens = () =>
    element.className
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const setTokens = (list) => {
    element.className = Array.from(new Set(list)).join(" ");
  };

  return {
    add(...names) {
      setTokens([...tokens(), ...names]);
    },
    remove(...names) {
      const drop = new Set(names);
      setTokens(tokens().filter((t) => !drop.has(t)));
    },
    toggle(name, force) {
      const has = tokens().includes(name);
      const shouldAdd = force === undefined ? !has : Boolean(force);
      if (shouldAdd && !has) {
        this.add(name);
      } else if (!shouldAdd && has) {
        this.remove(name);
      }
      return shouldAdd;
    },
    contains(name) {
      return tokens().includes(name);
    },
  };
}

function matchesSimpleSelector(element, selector) {
  let remaining = selector.trim();
  if (!remaining) {
    return false;
  }

  let expectedTag = null;
  const tagMatch = remaining.match(/^[a-zA-Z0-9_-]+/);
  if (tagMatch) {
    expectedTag = tagMatch[0].toUpperCase();
    remaining = remaining.slice(tagMatch[0].length);
  }
  if (expectedTag && element.tagName !== expectedTag) {
    return false;
  }

  while (remaining.length > 0) {
    if (remaining.startsWith("#")) {
      const m = remaining.match(/^#([a-zA-Z0-9_-]+)/);
      if (!m || element.id !== m[1]) {
        return false;
      }
      remaining = remaining.slice(m[0].length);
    } else if (remaining.startsWith(".")) {
      const m = remaining.match(/^\.([a-zA-Z0-9_-]+)/);
      if (!m || !element.classList.contains(m[1])) {
        return false;
      }
      remaining = remaining.slice(m[0].length);
    } else if (remaining.startsWith("[")) {
      const m = remaining.match(/^\[([a-zA-Z0-9_-]+)="([^"]*)"\]/);
      if (!m) {
        return false;
      }
      const attrName = m[1];
      const expectedValue = m[2];
      let actualValue = element.attributes[attrName];
      if (actualValue === undefined && attrName.startsWith("data-")) {
        const camel = attrName
          .slice(5)
          .replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
        actualValue = element.dataset[camel];
      }
      if (actualValue !== expectedValue) {
        return false;
      }
      remaining = remaining.slice(m[0].length);
    } else if (remaining.startsWith(":disabled")) {
      if (!element.disabled) {
        return false;
      }
      remaining = remaining.slice(":disabled".length);
    } else {
      return false;
    }
  }
  return true;
}

function matchesSelector(element, selector) {
  const parts = selector.trim().split(/\s+/);
  if (parts.length === 1) {
    return matchesSimpleSelector(element, parts[0]);
  }
  if (!matchesSimpleSelector(element, parts[parts.length - 1])) {
    return false;
  }
  let idx = parts.length - 2;
  let parent = element.parentNode;
  while (parent && idx >= 0) {
    if (matchesSimpleSelector(parent, parts[idx])) {
      idx -= 1;
    }
    parent = parent.parentNode;
  }
  return idx < 0;
}

export function createDomEnvironment({ fetchImpl, confirmImpl = () => true } = {}) {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, "utf8");
  for (const id of REQUIRED_HTML_IDS) {
    if (!indexHtml.includes(`id="${id}"`)) {
      throw new Error(`index.html is missing required id="${id}"`);
    }
  }

  let documentRef;

  class DomNode {
    constructor(tagName, id = "") {
      this.tagName = tagName.toUpperCase();
      this.id = id;
      this.className = "";
      this.classList = createClassList(this);
      this.dataset = {};
      this.attributes = {};
      this.children = [];
      this.parentNode = null;
      this.listeners = {};
      this.hidden = false;
      this.disabled = false;
      this.checked = false;
      this.value = "";
      this.textContent = "";
      this.type = "";
      this.htmlFor = "";
      this.autocomplete = "";
      this.dateTime = "";
      this.noValidate = false;
      this.rows = 0;
    }

    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === documentRef.body) {
          return true;
        }
        cur = cur.parentNode;
      }
      return false;
    }

    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === "id") {
        this.id = String(value);
      } else if (name === "class") {
        this.className = String(value);
      }
    }

    getAttribute(name) {
      return this.attributes[name] ?? null;
    }

    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) {
          return true;
        }
        cur = cur.parentNode;
      }
      return false;
    }

    _detachChildren(nodes) {
      for (const child of nodes) {
        if (documentRef.activeElement && child.contains(documentRef.activeElement)) {
          documentRef.activeElement = documentRef.body;
        }
        child.parentNode = null;
      }
    }

    appendChild(node) {
      if (node.tagName === "#DOCUMENT-FRAGMENT") {
        const items = [...node.children];
        node.children = [];
        for (const item of items) {
          this.appendChild(item);
        }
        return node;
      }
      if (node.parentNode) {
        node.parentNode.children = node.parentNode.children.filter((c) => c !== node);
      }
      node.parentNode = this;
      this.children.push(node);
      return node;
    }

    append(...nodes) {
      for (const node of nodes) {
        this.appendChild(node);
      }
    }

    prepend(...nodes) {
      for (let i = nodes.length - 1; i >= 0; i -= 1) {
        const node = nodes[i];
        if (node.parentNode) {
          node.parentNode.children = node.parentNode.children.filter((c) => c !== node);
        }
        node.parentNode = this;
        this.children.unshift(node);
      }
    }

    replaceChildren(...nodes) {
      this._detachChildren(this.children);
      this.children = [];
      for (const node of nodes) {
        this.appendChild(node);
      }
    }

    replaceWith(node) {
      const parent = this.parentNode;
      if (!parent) {
        return;
      }
      const index = parent.children.indexOf(this);
      if (index === -1) {
        return;
      }
      this._detachChildren([this]);
      if (node.parentNode) {
        node.parentNode.children = node.parentNode.children.filter((c) => c !== node);
      }
      node.parentNode = parent;
      parent.children.splice(index, 1, node);
    }

    remove() {
      if (!this.parentNode) {
        return;
      }
      const parent = this.parentNode;
      parent.children = parent.children.filter((c) => c !== this);
      this._detachChildren([this]);
    }

    focus() {
      if (this.disabled) {
        return;
      }
      documentRef.activeElement = this;
    }

    reset() {
      for (const desc of this._walk()) {
        if (desc.tagName === "INPUT" || desc.tagName === "TEXTAREA") {
          desc.value = "";
          desc.checked = false;
        }
      }
    }

    addEventListener(type, handler) {
      if (!this.listeners[type]) {
        this.listeners[type] = [];
      }
      this.listeners[type].push(handler);
    }

    async dispatchEvent(type, extra = {}) {
      let defaultPrevented = false;
      const event = {
        type,
        target: this,
        currentTarget: this,
        preventDefault() {
          defaultPrevented = true;
        },
        get defaultPrevented() {
          return defaultPrevented;
        },
        ...extra,
      };
      const handlers = this.listeners[type] || [];
      for (const handler of handlers) {
        await handler(event);
      }
      return event;
    }

    _walk() {
      const all = [];
      for (const child of this.children) {
        all.push(child);
        all.push(...child._walk());
      }
      return all;
    }

    querySelectorAll(selector) {
      return this._walk().filter((node) => matchesSelector(node, selector));
    }

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  const body = new DomNode("body");
  const elementsById = new Map();
  const makeShellElement = (tag, id, extra = {}) => {
    const el = new DomNode(tag, id);
    Object.assign(el, extra);
    body.appendChild(el);
    elementsById.set(id, el);
    return el;
  };

  makeShellElement("dl", "task-summary");
  makeShellElement("dd", "count-total", { textContent: "0" });
  makeShellElement("dd", "count-pending", { textContent: "0" });
  makeShellElement("dd", "count-completed", { textContent: "0" });

  const taskForm = makeShellElement("form", "task-form");
  const titleInput = new DomNode("input", "task-title");
  const descriptionInput = new DomNode("textarea", "task-description");
  const formError = new DomNode("div", "form-error");
  formError.hidden = true;
  const submitBtn = new DomNode("button", "submit-btn");
  submitBtn.type = "submit";
  taskForm.append(titleInput, descriptionInput, formError, submitBtn);
  elementsById.set("task-title", titleInput);
  elementsById.set("task-description", descriptionInput);
  elementsById.set("form-error", formError);
  elementsById.set("submit-btn", submitBtn);

  makeShellElement("div", "list-error", { hidden: true });
  makeShellElement("p", "status-announcement");
  makeShellElement("p", "empty-state", { hidden: true });
  makeShellElement("ul", "task-list");

  documentRef = {
    readyState: "complete",
    body,
    activeElement: body,
    listeners: {},
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    createElement(tag) {
      return new DomNode(tag);
    },
    createDocumentFragment() {
      return new DomNode("#document-fragment");
    },
    addEventListener(type, fn) {
      if (!this.listeners[type]) {
        this.listeners[type] = [];
      }
      this.listeners[type].push(fn);
    },
  };

  let currentFetch = fetchImpl;
  let currentConfirm = confirmImpl;

  const sandbox = {
    document: documentRef,
    window: {
      confirm: (...args) => currentConfirm(...args),
    },
    fetch: (...args) => currentFetch(...args),
    Date,
    Array,
    Set,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    console,
  };

  const appCode = fs.readFileSync(APP_JS_PATH, "utf8");
  vm.createContext(sandbox);
  vm.runInContext(appCode, sandbox, { filename: APP_JS_PATH });

  return {
    document: documentRef,
    elements: Object.fromEntries(elementsById),
    setFetch(fn) {
      currentFetch = fn;
    },
    setConfirm(fn) {
      currentConfirm = fn;
    },
    async flush() {
      for (let i = 0; i < 6; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    },
  };
}

export function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

export function jsonResponse(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    async json() {
      return body;
    },
  };
}
