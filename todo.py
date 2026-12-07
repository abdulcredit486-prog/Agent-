#!/usr/bin/env python3
"""Command-line to-do list. Tasks persist in todos.json beside this file."""

import json
import sys
from pathlib import Path

STORE = Path(__file__).resolve().parent / "todos.json"
USAGE = "usage: python3 todo.py add <text> | list | complete <number>"


def load_tasks():
    if not STORE.exists():
        return []
    try:
        data = json.loads(STORE.read_text())
    except json.JSONDecodeError as error:
        raise SystemExit(f"todo: cannot read {STORE.name}: {error}") from error
    if not isinstance(data, list):
        raise SystemExit(f"todo: {STORE.name} is not a list of tasks")
    return data


def save_tasks(tasks):
    STORE.write_text(json.dumps(tasks, indent=2) + "\n")


def fail(message):
    print(f"todo: {message}", file=sys.stderr)
    raise SystemExit(1)


def add_task(text):
    task = text.strip()
    if not task:
        fail("add needs task text")
    tasks = load_tasks()
    tasks.append({"text": task, "done": False})
    save_tasks(tasks)


def list_tasks():
    tasks = load_tasks()
    if not tasks:
        print("No tasks.")
        return
    for number, task in enumerate(tasks, start=1):
        state = "complete" if task.get("done") else "open"
        print(f"{number}. [{state}] {task.get('text', '')}")


def complete_task(raw_number):
    try:
        number = int(raw_number)
    except ValueError:
        fail("complete needs a task number")
    tasks = load_tasks()
    if number < 1 or number > len(tasks):
        fail(f"no task {number}")
    tasks[number - 1]["done"] = True
    save_tasks(tasks)


def main(argv):
    if len(argv) < 2 or argv[1] not in {"add", "list", "complete"}:
        print(USAGE, file=sys.stderr)
        raise SystemExit(1)
    command = argv[1]
    if command == "add":
        add_task(" ".join(argv[2:]))
    elif command == "list":
        list_tasks()
    else:
        if len(argv) != 3:
            fail("complete needs a task number")
        complete_task(argv[2])


if __name__ == "__main__":
    main(sys.argv)
