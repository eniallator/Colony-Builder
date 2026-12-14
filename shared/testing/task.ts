import { timeStep } from "./time.ts";
import { addTasks } from "#src/task/helpers";
import { unsafeTaskId, type Task, type TaskList } from "#src/task/types";
import type { EntityId } from "#src/world/entity/types";
import type { World } from "#src/world/world";

/** A task list holding `tasks` in order, which repeats unless given a `mode`. */
export const taskListOf = (
  tasks: Task[] = [],
  mode: TaskList["mode"] = "loop"
): TaskList => {
  const list: TaskList = { tasks: new Map(), nextId: unsafeTaskId(0), mode };
  addTasks(list, tasks);
  return list;
};

/** The entity as the task code is given it, as it stands in the world. */
export const entityParams = (world: World, id: EntityId) => ({
  id,
  position: world.entities.get(id, "position"),
  inventory: world.entities.optGet(id, "inventory"),
});

/**
 * What a task runner is given to carry out `task` for the entity, with the
 * clock at `now`.
 */
export const taskContext = <T extends Task>(
  world: World,
  id: EntityId,
  task: T,
  now: number = 0
) => ({
  entity: entityParams(world, id),
  task,
  world,
  time: { ...timeStep(0), now },
});
