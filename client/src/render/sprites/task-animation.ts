import {
  getDataConfig,
  type Pos,
  type Task,
  type TaskList,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { vector } from "vectyped/functional";

/**
 * An animation a worker plays while it does a task. It names the worker's
 * sprites: `<type>_<animation>_<facing>`.
 */
export type TaskAnimation = "gather" | "process";

/** The task being done now, which is none while the list rests. */
export const currentTask = (
  taskList: TaskList | undefined
): Task | undefined =>
  taskList?.mode === "rest" ? undefined : taskList?.tasks.values().next().value;

/**
 * The animation a worker at `position` plays for `task`, if the task has one
 * going: a gather once its swing has started, or work on a process which is
 * under way and in reach.
 */
export const taskAnimation = (
  world: World,
  position: Pos,
  task: Task | undefined
): TaskAnimation | undefined => {
  if (task == null) return undefined;

  switch (task.type) {
    // The swing starts once it is in range, which is when it has an end time.
    case "gatherTile":
    case "gatherStructure":
      return task.endsAt != null ? "gather" : undefined;

    case "workProcess": {
      const { radius } = getDataConfig().tasks;
      const at = world.entities.optGet(task.processor, "position");
      const process = world.entities.optGet(task.processor, "process");
      if (at == null || vector.sqrDistTo(position, at) > radius ** 2) {
        return undefined;
      }
      // Taking something apart is swung at like gathering.
      return process?.type === "active"
        ? "process"
        : process?.type === "dismantling"
          ? "gather"
          : undefined;
    }

    case "gatherEntity":
    case "dropInventory":
    case "transferInventory":
    case "placeItem":
    case "placeBuilding":
      return undefined;

    default:
      return checkExhausted(task);
  }
};
