import {
  addItemToInventory,
  cleanTask,
  dropInventory,
  getDataConfig,
  getRecipe,
  holdsMaterials,
  isBuilding,
  isWorkable,
  moveItems,
  place,
  placeableAt,
  takeFromInventory,
  type DropInventory,
  type EntityId,
  type EntityType,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Inventory,
  type PlaceItem,
  type Task,
  type TransferInventory,
  type WorkProcess,
  type World,
} from "@colony-builder/shared";
import { checkExhausted, tuple } from "niall-utils/core";
import { Vector } from "vectyped";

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

    case "workProcess":
      return isWorkable(world, task.processor);

    default:
      return checkExhausted(task);
  }
};

const gatherTileTask: TaskRunner<GatherTile> = ctx => {
  const { entity, task, world, time } = ctx;
  // The target is wherever the tile was clicked.
  const centre = centreOf(task.target.copy().floor());
  const inRange = approach(world, entity, centre);

  const result = tickTimer(task, inRange, time.now);
  const targetTile = world.terrain.optTileAt(task.target.x(), task.target.y());
  const drop =
    targetTile != null ? getDataConfig().drops.tiles.get(targetTile) : null;

  if (result.done && drop != null) {
    collect(entity, centre, world, into => {
      addItemToInventory(into, rollDrop(drop));
    });
  }
  return result;
};

const gatherStructureTask: TaskRunner<GatherStructure> = ctx => {
  const { entity, task, world, time } = ctx;
  const structure = world.structures.optGetStructure(
    task.regionId,
    task.subRegionId
  );
  if (structure == null) return { done: true };

  const position = Vector.create(...structure.worldPos);
  const inRange = approach(world, entity, position);

  const result = tickTimer(task, inRange, time.now);
  const drop = getDataConfig().drops.structures.get(structure.type);

  if (result.done) {
    if (drop != null) {
      collect(entity, position, world, into => {
        addItemToInventory(into, rollDrop(drop));
      });
    }
    world.structures.deleteStructure(task.regionId, task.subRegionId);
  }
  return result;
};

const gatherEntityTask: TaskRunner<GatherEntity> = ctx => {
  const { entity, task, world, time } = ctx;
  const srcDest = world.entities.optGet(entity.id, "destination");
  const targetPos = world.entities.optGet(task.id, "position");
  if (targetPos == null) return { done: true };

  const { tasks } = getDataConfig();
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
  const result = tickTimer(task, inRange, time.now, 0);
  const targetType = world.entities.optGet(task.id, "type");
  const drop =
    targetType != null ? getDataConfig().drops.entities.get(targetType) : null;

  if (result.done) {
    if (drop != null) {
      collect(entity, targetPos, world, into => {
        addItemToInventory(into, rollDrop(drop));
        // Whatever it was holding comes with it.
        const held = world.entities.optGet(task.id, "inventory");
        if (held != null) {
          moveItems(held, into);
          // What there is no room for is left on the ground.
          dropInventory(held, targetPos, world, entity.id);
        }
        // So does the work under way on it.
        const process = world.entities.optGet(task.id, "process");
        if (process?.type === "active") {
          for (const item of getRecipe(process.recipe).inputs) {
            addItemToInventory(into, item);
          }
        }
      });
    }
    world.entities.despawn(task.id);
  }
  return result;
};

const dropInventoryTask: TaskRunner<DropInventory> = ctx => {
  const { entity, task, world } = ctx;
  const { inventory } = entity;
  // Nothing to drop.
  if (inventory == null) return { done: true };

  const { target, items } = task;
  // A target is a tile, and everything lands around its middle.
  const spot = target != null ? centreOf(target) : entity.position;
  if (!approach(world, entity, spot)) return { done: false };

  dropInventory(inventory, spot, world, entity.id, items);
  return { done: true };
};

const transferInventoryTask: TaskRunner<TransferInventory> = ctx => {
  const { entity, task, world } = ctx;
  const { inventory } = entity;
  const theirs = world.entities.optGet(task.targetId, "inventory");
  const position = world.entities.optGet(task.targetId, "position");
  // Nowhere to hold items, or the target has gone.
  if (inventory == null || theirs == null || position == null) {
    return { done: true };
  }

  if (!approach(world, entity, position, getDataConfig().placing.radius)) {
    return { done: false };
  }

  const [from, to] =
    task.direction === "give"
      ? tuple(inventory, theirs)
      : tuple(theirs, inventory);
  moveItems(from, to, task.items);
  world.entities.add(task.targetId, "inventory", theirs);
  return { done: true };
};

const placeItemTask: TaskRunner<PlaceItem> = ctx => {
  const { entity, task, world } = ctx;
  const { itemType, target } = task;
  const { inventory } = entity;
  const held = inventory?.items[itemType];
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
    return { done: false };
  }

  takeFromInventory(inventory, itemType, placeable.cost);
  // Unturned, things start at their top left and run right, so face that way.
  place(world, placeable, target.copy(), task.facing ?? "right");
  return { done: true };
};

const workProcessTask: TaskRunner<WorkProcess> = ctx => {
  const { entity, task, world, time, workers } = ctx;
  const { processor } = task;
  const process = world.entities.optGet(processor, "process");
  const type = world.entities.optGet(processor, "type");
  const result = world.entities.optGet(processor, "result");
  const { processors, construction } = getDataConfig().processing;
  // A site is worked as what it will be is built.
  const config =
    result != null
      ? construction.get(result.type)
      : type != null
        ? processors.get(type)
        : undefined;
  if (config == null || process == null) return { done: true };

  // With nothing to make yet, a building's worker waits for something to be
  // chosen or delivered, and a pile's is done.
  if (
    process.type === "idle" ||
    (process.type === "queued" &&
      !holdsMaterials(world, processor, process.recipe))
  ) {
    return { done: !isBuilding(world, processor) };
  }

  if (!approach(world, entity, world.entities.get(processor, "position"))) {
    return { done: false };
  }

  // The nth worker adds 1/n of the first's speed.
  const numWorkers = (workers.get(processor) ?? 0) + 1;
  workers.set(processor, numWorkers);
  const share = time.delta / numWorkers;

  if (process.type === "dismantling") {
    const dismantled =
      process.progress + share / getDataConfig().tasks.dismantleDuration;
    if (dismantled < 1) {
      world.entities.add(processor, "process", {
        ...process,
        progress: dismantled,
      });
      return { done: false };
    }

    // Whoever finishes gets everything: what it holds, what its work under way
    // took, what it was built from and what founded it.
    const position = world.entities.get(processor, "position");
    const built = result?.type ?? type;
    const returned: Inventory = { items: {} };
    moveItems(world.entities.get(processor, "inventory"), returned);
    const { previous } = process;
    // A site's were taken by its work, which is that under way.
    // The type is there, or there would be no config to work it by.
    const building =
      result == null ? construction.get(type as EntityType) : undefined;
    const materials = [
      ...(previous.type === "active" ? getRecipe(previous.recipe).inputs : []),
      ...(building != null ? getRecipe(building.recipe).inputs : []),
    ];
    for (const item of materials) addItemToInventory(returned, item);
    const founder = [...getDataConfig().placing.placeables].find(
      ([, placeable]) =>
        placeable.domain === "entity" && placeable.type === built
    );
    if (founder != null) {
      addItemToInventory(returned, {
        type: founder[0],
        count: founder[1].cost,
      });
    }

    collect(entity, position, world, into => {
      moveItems(returned, into);
      // What there is no room for is left on the ground.
      dropInventory(returned, position, world, entity.id);
    });
    world.entities.despawn(processor);
    return { done: true };
  }

  // The materials go into the work as it starts.
  if (process.type === "queued") {
    const inventory = world.entities.get(processor, "inventory");
    for (const { type: tpe, count } of getRecipe(process.recipe).inputs) {
      takeFromInventory(inventory, tpe, count);
    }
    // A site being built has all it needs, so takes no more.
    world.entities.add(
      processor,
      "inventory",
      result != null ? { items: inventory.items, types: [] } : inventory
    );
  }

  const progress =
    (process.type === "active" ? process.progress : 0) +
    share / config.duration;
  world.entities.add(processor, "process", {
    type: "active",
    recipe: process.recipe,
    progress: Math.min(1, progress),
  });
  return { done: false };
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
