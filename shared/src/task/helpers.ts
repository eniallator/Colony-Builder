import { MAX_TASKS } from "../constants.ts";
import {
  unsafeTaskId,
  type Task,
  type TaskId,
  type TaskList,
} from "./types.ts";

const TASK_ID_COUNT = 2 ** 16;

export const cleanTask = (task: Task): Task =>
  "endsAt" in task ? { ...task, endsAt: undefined } : task;

export const addTasks = (list: TaskList, tasks: Task[]): void => {
  for (const task of tasks.slice(0, MAX_TASKS - list.tasks.size)) {
    let id: TaskId;
    do {
      id = list.nextId;
      list.nextId = unsafeTaskId((id + 1) % TASK_ID_COUNT);
    } while (list.tasks.has(id));
    list.tasks.set(id, task);
  }
};
