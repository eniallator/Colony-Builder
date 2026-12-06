import {
  addItemToInventory,
  cleanTask,
  dropInventory,
  getDataConfig,
  mergeInventories,
  place,
  placeableAt,
  regionIdsToWorldPos,
  takeFromInventory,
  type DropInventory,
  type EntityId,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type PlaceItem,
  type Task,
  type WorkProcess,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { Vector } from "vectyped";

import { holdsMaterials } from "../process/helpers.ts";
import type { ServerSystem } from "../system.ts";
import {
  approach,
  centreOf,
  collect,
  destinationFor,
  isInRange,
  rollDrop,
  tickTimer,
} from "./helpers.ts";
import type {
  EntityParams,
  TaskByType,
  TaskRunner,
  TaskRunnerCtx,
  TaskRunners,
} from "./types.ts";

/**
 * Whether `task` can be carried out: gathering needs a target that drops
 * something, and placing a spot which allows what's placed.
 */
export const isValidTask = (world: World, task: Task): boolean => {
  const { drops } = getDataConfig();
  switch (task.type) {
    case "gatherTile": {
      const tile = world.terrain.optTileAt(task.target.x(), task.target.y());
      return tile != null && drops.tiles.has(tile);
    }

    case "gatherEntity": {
      const type = world.entities.optGet(task.id, "type");
      return type != null && drops.entities.has(type);
    }

    case "gatherStructure": {
      const structure = world.structures.optGetStructure(
        task.regionId,
        task.subRegionId
      );
      return structure != null && drops.structures.has(structure.type);
    }

    case "dropInventory":
      return true;

    case "placeItem":
      return placeableAt(world, task.itemType, task.target) != null;

    case "workProcess":
      return world.entities.optGet(task.processor, "process") != null;

    default:
      return checkExhausted(task);
  }
};

const gatherTileTask: TaskRunner<GatherTile> = ctx => {
  const { entity, task, world, time } = ctx;
  // The target is wherever the tile was clicked.
  const centre = centreOf(task.target.copy().floor());
  const inRange = approach(world, entity, centre);

  const { done, changed } = tickTimer(task, inRange, time.now);
  const targetTile = world.terrain.optTileAt(task.target.x(), task.target.y());
  const drop =
    targetTile != null ? getDataConfig().drops.tiles.get(targetTile) : null;

  if (done) {
    if (drop != null) {
      collect(entity, centre, world, into => {
        addItemToInventory(into, rollDrop(drop));
      });
    }
    return { done: true };
  } else return { done: false, changed };
};

const gatherEntityTask: TaskRunner<GatherEntity> = ctx => {
  const { entity, task, world, time } = ctx;
  const srcDest = world.entities.optGet(entity.id, "destination");
  const targetPos = world.entities.optGet(task.id, "position");
  if (targetPos == null) return { done: true };

  const { tasks, processing } = getDataConfig();
  const inRange = isInRange(entity, targetPos);
  if (
    !inRange &&
    (srcDest == null || srcDest.sqrDistTo(targetPos) > tasks.radius ** 2)
  ) {
    world.entities.add(
      entity.id,
      "destination",
      destinationFor(entity, targetPos)
    );
  }

  // Entities are picked up instantly.
  const { done, changed } = tickTimer(task, inRange, time.now, 0);
  const targetType = world.entities.optGet(task.id, "type");
  const drop =
    targetType != null ? getDataConfig().drops.entities.get(targetType) : null;

  if (done) {
    if (drop != null) {
      collect(entity, targetPos, world, into => {
        addItemToInventory(into, rollDrop(drop));
        // Whatever it was holding comes with it.
        const held = world.entities.optGet(task.id, "inventory");
        if (held != null) mergeInventories(held, into);
        // So does the work under way on it.
        const process = world.entities.optGet(task.id, "process");
        if (process?.type === "active") {
          for (const item of processing.recipes[process.recipe].inputs) {
            addItemToInventory(into, item);
          }
        }
      });
    }
    world.entities.despawn(task.id);
    return { done: true };
  } else return { done: false, changed };
};

const gatherStructureTask: TaskRunner<GatherStructure> = ctx => {
  const { entity, task, world, time } = ctx;
  const structure = world.structures.optGetStructure(
    task.regionId,
    task.subRegionId
  );
  if (structure == null) return { done: true };

  // A structure stands on its position, which can be anywhere within a tile.
  const position = Vector.create(
    ...regionIdsToWorldPos(task.regionId, task.subRegionId)
  );
  const inRange = approach(world, entity, position);

  const { done, changed } = tickTimer(task, inRange, time.now);
  const drop = getDataConfig().drops.structures.get(structure.type);

  if (done) {
    if (drop != null) {
      collect(entity, position, world, into => {
        addItemToInventory(into, rollDrop(drop));
      });
    }
    world.structures.deleteStructure(task.regionId, task.subRegionId);
    return { done: true };
  } else return { done: false, changed };
};

const dropInventoryTask: TaskRunner<DropInventory> = ctx => {
  const { entity, task, world } = ctx;
  const { inventory } = entity;
  // Nothing to drop.
  if (inventory == null) return { done: true };

  if (!approach(world, entity, centreOf(task.target))) {
    return { done: false, changed: false };
  }

  dropInventory(inventory, task.target, world, entity.id);
  return { done: true };
};

const placeItemTask: TaskRunner<PlaceItem> = ctx => {
  const { entity, task, world } = ctx;
  const { itemType, target } = task;
  const { inventory } = entity;
  const held = inventory?.[itemType];
  const placeable = placeableAt(world, itemType, target);
  // Not enough left to place, or the spot no longer allows it.
  if (
    inventory == null ||
    held == null ||
    placeable == null ||
    held.count < placeable.cost
  ) {
    return { done: true };
  }

  if (!approach(world, entity, target, getDataConfig().placing.radius)) {
    return { done: false, changed: false };
  }

  takeFromInventory(inventory, itemType, placeable.cost);
  place(world, placeable, target.copy());
  return { done: true };
};

const workProcessTask: TaskRunner<WorkProcess> = ctx => {
  const { entity, task, world, time, workers } = ctx;
  const { processor } = task;
  const { processing } = getDataConfig();
  const process = world.entities.optGet(processor, "process");
  // Nothing to make yet, so it is skipped.
  if (
    process == null ||
    process.type === "idle" ||
    (process.type === "queued" &&
      !holdsMaterials(world, processor, process.recipe))
  ) {
    return { done: true };
  }

  if (!approach(world, entity, world.entities.get(processor, "position"))) {
    return { done: false, changed: false };
  }

  // The materials go into the work as it starts.
  if (process.type === "queued") {
    const inventory = world.entities.get(processor, "inventory");
    for (const { type: tpe, count } of processing.recipes[process.recipe]
      .inputs) {
      takeFromInventory(inventory, tpe, count);
    }
    world.entities.add(processor, "inventory", inventory);
  }

  // The nth worker adds 1/n of the first's speed.
  const numWorkers = (workers.get(processor) ?? 0) + 1;
  workers.set(processor, numWorkers);
  const progress =
    (process.type === "active" ? process.progress : 0) +
    time.delta / processing.duration / numWorkers;
  world.entities.add(processor, "process", {
    type: "active",
    recipe: process.recipe,
    progress: Math.min(1, progress),
  });
  return { done: false, changed: false };
};

const taskRunners: TaskRunners = {
  gatherTile: gatherTileTask,
  gatherEntity: gatherEntityTask,
  gatherStructure: gatherStructureTask,
  dropInventory: dropInventoryTask,
  placeItem: placeItemTask,
  workProcess: workProcessTask,
};

// Generic over the type, so a union of tasks picks no particular runner.
const runTask = <K extends keyof TaskByType>(
  type: K,
  ctx: TaskRunnerCtx<TaskByType[K]>
) => taskRunners[type](ctx);

export const taskSystem: ServerSystem = ({ world, time }) => {
  const workers = new Map<EntityId, number>();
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
    const result = runTask(task.type, { entity, task, world, time, workers });

    // Components are only tracked as changed when re-added
    if (result.done) {
      taskList.tasks.delete(taskId);
      const repeated = cleanTask(task);
      // Not if it used up its target, as placing does with its spot.
      if (
        taskList.mode === "loop" &&
        task.type !== "placeItem" &&
        isValidTask(world, repeated)
      ) {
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
