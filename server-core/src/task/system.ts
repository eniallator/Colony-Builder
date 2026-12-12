import {
  canWork,
  cleanTask,
  getDataConfig,
  isWorkable,
  placeableAt,
  type EntityId,
  type Task,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import type { ServerSystem } from "../system/types.ts";
import {
  dropInventoryTask,
  gatherEntityTask,
  gatherStructureTask,
  gatherTileTask,
  placeItemTask,
  transferInventoryTask,
  workProcessTask,
} from "./runners/index.ts";
import type {
  EntityParams,
  TaskByType,
  TaskRunnerCtx,
  TaskRunners,
} from "./types.ts";

/**
 * Whether the entity `id` can carry out `task`: gathering needs a target that
 * drops something, and placing a spot which allows what's placed. `repeat` asks
 * about queueing it again once done, which a one-off can't be.
 */
export const isValidTask = (
  world: World,
  id: EntityId,
  task: Task,
  repeat: boolean = false
): boolean => {
  const { drops } = getDataConfig();
  switch (task.type) {
    case "gatherTile": {
      const tile = world.terrain.optTileAt(task.target.x(), task.target.y());
      return tile != null && drops.tiles.has(tile);
    }

    case "gatherEntity": {
      const type = world.entities.optGet(task.id, "type");
      return task.id !== id && type != null && drops.entities.has(type);
    }

    case "gatherStructure": {
      const structure = world.structures.optGetStructure(
        task.regionId,
        task.subRegionId
      );
      return structure != null && drops.structures.has(structure.type);
    }

    // A drop where the entity stands is a one-off.
    case "dropInventory":
      return !repeat || task.target != null;

    // Players can be given items, but have none taken from them, and a player's
    // own transfer is a one-off.
    case "transferInventory":
      return (
        task.targetId !== id &&
        world.entities.optGet(task.targetId, "inventory") != null &&
        !(
          task.direction === "take" &&
          world.entities.optGet(task.targetId, "type") === "player"
        ) &&
        !(repeat && world.entities.optGet(id, "type") === "player")
      );

    // Placing uses up its spot.
    case "placeItem":
      return !repeat && placeableAt(world, task.itemType, task.target) != null;

    // Robots can't work a pile. What is to be done to the process may be what
    // makes it workable.
    case "workProcess":
      return (
        (task.action != null || isWorkable(world, task.processor)) &&
        canWork(world, id, task.processor)
      );

    default:
      return checkExhausted(task);
  }
};

const taskRunners: TaskRunners = {
  gatherTile: gatherTileTask,
  gatherEntity: gatherEntityTask,
  gatherStructure: gatherStructureTask,
  dropInventory: dropInventoryTask,
  transferInventory: transferInventoryTask,
  placeItem: placeItemTask,
  workProcess: workProcessTask,
};

// Generic over the type, so a union of tasks picks no particular runner.
const runTask = <K extends keyof TaskByType>(
  type: K,
  ctx: TaskRunnerCtx<TaskByType[K]>
) => taskRunners[type](ctx);

export const taskSystem: ServerSystem = ({ world, time }) => {
  for (const id of world.entities.query("taskList", "position")) {
    // Gone if another entity gathered it earlier in this tick.
    const taskList = world.entities.optGet(id, "taskList");
    if (taskList == null || taskList.mode === "rest") continue;
    const entity: EntityParams = {
      id,
      position: world.entities.get(id, "position"),
      inventory: world.entities.optGet(id, "inventory"),
    };

    const [first] = taskList.tasks;
    if (first == null) continue;
    const [taskId, task] = first;
    const result = runTask(task.type, { entity, task, world, time });

    // Components are only tracked as changed when re-added
    if (result.done) {
      taskList.tasks.delete(taskId);
      const repeated = cleanTask(task);
      if (taskList.mode === "loop" && isValidTask(world, id, repeated, true)) {
        // To the back, under the same id.
        taskList.tasks.set(taskId, repeated);
      }
      world.entities.add(id, "taskList", taskList);
      if (entity.inventory != null) {
        world.entities.add(id, "inventory", entity.inventory);
      }
    } else if (result.changed) {
      world.entities.add(id, "taskList", taskList);
    }
  }
};
