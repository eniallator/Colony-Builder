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

export const addTasks = (list: TaskList, tasks: Task[]): void => {
  const { maxTasks } = getDataConfig().tasks;
  for (const task of tasks.slice(0, maxTasks - list.tasks.size)) {
    let id: TaskId;
    do {
      id = list.nextId;
      list.nextId = unsafeTaskId((id + 1) % TASK_ID_COUNT);
    } while (list.tasks.has(id));
    list.tasks.set(id, task);
  }
};
