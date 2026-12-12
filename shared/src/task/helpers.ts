import { tuple } from "niall-utils/core";

import { getDataConfig } from "../config/index.ts";
import {
  unsafeTaskId,
  type Task,
  type TaskId,
  type TaskList,
} from "./types.ts";

const TASK_ID_COUNT = 2 ** 16;

export const cleanTask = (task: Task): Task => {
  if (!("endsAt" in task)) return task;
  const { endsAt: _endsAt, ...clean } = task;
  return clean;
};

/** Puts `tasks` into the list at `index`, which is its end unless given. */
export const addTasks = (
  list: TaskList,
  tasks: Task[],
  index: number = list.tasks.size
): void => {
  const { maxTasks } = getDataConfig().tasks;
  const room = Math.max(0, maxTasks - list.tasks.size);
  const added = tasks.slice(0, room).map(task => {
    let id: TaskId;
    do {
      id = list.nextId;
      list.nextId = unsafeTaskId((id + 1) % TASK_ID_COUNT);
    } while (list.tasks.has(id));
    return tuple(id, task);
  });
  const entries = [...list.tasks];
  entries.splice(index, 0, ...added);
  list.tasks = new Map(entries);
};
