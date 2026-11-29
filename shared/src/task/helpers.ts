import { MAX_TASKS } from "../constants.ts";
import {
  unsafeTaskId,
  type Task,
  type TaskId,
  type TaskList,
} from "./types.ts";

// Task ids are sent as a `u16`.
const TASK_ID_COUNT = 2 ** 16;

export const cleanTask = (task: Task): Task =>
  "endsAt" in task ? { ...task, endsAt: undefined } : task;

/**
 * Adds the tasks to the end of the list, leaving out any there is no room for.
 * Ids count up, wrapping around and skipping those in use, so a removed task's
 * id isn't given out again for a long while.
 */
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
