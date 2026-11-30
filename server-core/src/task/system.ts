import {
  addItemToInventory,
  cleanTask,
  dropInventory,
  mergeInventories,
  PLACE_RADIUS,
  placeableAt,
  regionIdsToWorldPos,
  TASK_DURATION,
  TASK_RADIUS,
  type DropInventory,
  type EntityType,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Inventory,
  type Item,
  type PlaceItem,
  type StructureType,
  type Task,
  type Tile,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { Vector } from "vectyped";

import type { ServerSystem } from "../system.ts";
import { centreOf, destinationFor, isInRange } from "./helpers.ts";
import type { EntityParams, TaskRunner, TaskRunners } from "./types.ts";

const randIntRange = (start: number, end: number, exp: number = 1) =>
  Math.round(start + Math.random() ** exp * (end - start));

const tileDrops: Partial<Record<Tile, () => Item>> = {
  iron_deposit: () => ({
    id: "iron_ore",
    count: randIntRange(1, 3),
    data: true,
  }),
  copper_deposit: () => ({
    id: "copper_ore",
    count: randIntRange(1, 3),
    data: true,
  }),
  stone: () => ({
    id: "rock",
    count: randIntRange(1, 3),
    data: true,
  }),
};

const structureDrops: Partial<Record<StructureType, () => Item>> = {
  tree: () => ({ id: "log", count: randIntRange(1, 4, 1.5), data: true }),
  cactus: () => ({ id: "cactus", count: randIntRange(1, 4, 1.5), data: true }),
  mushroom: () => ({ id: "mushroom", count: randIntRange(1, 3), data: true }),
  fern: () => ({ id: "fibre", count: randIntRange(1, 3), data: true }),
};

const entityDrops: Partial<Record<EntityType, () => Item>> = {
  robot: () => ({ id: "robot", count: 1, data: true }),
};

/**
 * Whether `task` can be carried out: gathering needs a target that drops
 * something, and placing a spot which allows the item.
 */
export const isValidTask = (world: World, task: Task): boolean => {
  switch (task.type) {
    case "gatherTile": {
      const tile = world.terrain.optTileAt(task.target.x(), task.target.y());
      return tile != null && tileDrops[tile] != null;
    }

    case "gatherEntity": {
      const type = world.entities.optGet(task.id, "type");
      return type != null && entityDrops[type] != null;
    }

    case "gatherStructure": {
      const structure = world.structures.optGetStructure(
        task.regionId,
        task.subRegionId
      );
      return structure != null && structureDrops[structure.type] != null;
    }

    case "dropInventory":
      return true;

    case "placeItem":
      return placeableAt(world, task.itemId, task.target) != null;

    default:
      return checkExhausted(task);
  }
};

const tickTimer = (
  task: { endsAt: number | undefined },
  inRange: boolean,
  now: number,
  duration: number = TASK_DURATION
): { done: boolean; changed: boolean } => {
  if (!inRange) {
    const changed = task.endsAt != null;
    task.endsAt = undefined;
    return { done: false, changed };
  }

  const changed = task.endsAt == null;
  task.endsAt ??= now + duration;

  // With no duration, it is done on the tick which starts it.
  return { done: now >= task.endsAt, changed };
};

const collect = (
  { inventory }: EntityParams,
  position: Vector<2>,
  world: World,
  fill: (into: Inventory) => void
): void => {
  const into = inventory ?? {};
  fill(into);
  if (inventory == null) dropInventory(into, position, world);
};

const gatherTileTask: TaskRunner<GatherTile> = ctx => {
  const { entity, task, world, time } = ctx;
  const centre = centreOf(task.target);
  const inRange = isInRange(entity, centre);
  if (!inRange && world.entities.optGet(entity.id, "destination") == null) {
    world.entities.add(
      entity.id,
      "destination",
      destinationFor(entity, centre)
    );
  }

  const { done, changed } = tickTimer(task, inRange, time.now);
  const targetTile = world.terrain.optTileAt(task.target.x(), task.target.y());
  const gatheredItem = targetTile != null ? tileDrops[targetTile] : null;

  if (done) {
    if (gatheredItem != null) {
      collect(entity, centre, world, into => {
        addItemToInventory(into, gatheredItem());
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

  const inRange = isInRange(entity, targetPos);
  if (
    !inRange &&
    (srcDest == null || srcDest.sqrDistTo(targetPos) > TASK_RADIUS ** 2)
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
  const gatheredItem = targetType != null ? entityDrops[targetType] : null;

  if (done) {
    if (gatheredItem != null) {
      collect(entity, targetPos, world, into => {
        addItemToInventory(into, gatheredItem());
        // Whatever it was holding comes with it.
        const held = world.entities.optGet(task.id, "inventory");
        if (held != null) mergeInventories(held, into);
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

  const centre = centreOf(
    Vector.create(...regionIdsToWorldPos(task.regionId, task.subRegionId))
  );
  const inRange = isInRange(entity, centre);
  if (!inRange && world.entities.optGet(entity.id, "destination") == null) {
    world.entities.add(
      entity.id,
      "destination",
      destinationFor(entity, centre)
    );
  }

  const { done, changed } = tickTimer(task, inRange, time.now);
  const gatheredItem = structureDrops[structure.type];

  if (done) {
    if (gatheredItem != null) {
      collect(entity, centre, world, into => {
        addItemToInventory(into, gatheredItem());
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

  const centre = centreOf(task.target);
  if (!isInRange(entity, centre)) {
    if (world.entities.optGet(entity.id, "destination") == null) {
      world.entities.add(
        entity.id,
        "destination",
        destinationFor(entity, centre)
      );
    }

    return { done: false, changed: false };
  }

  dropInventory(inventory, task.target, world);
  return { done: true };
};

const placeItemTask: TaskRunner<PlaceItem> = ctx => {
  const { entity, task, world } = ctx;
  const { itemId, target } = task;
  const { inventory } = entity;
  const held = inventory?.[itemId];
  const placeable = placeableAt(world, itemId, target);
  // Nothing left to place, or the spot no longer allows it.
  if (inventory == null || held == null || placeable == null) {
    return { done: true };
  }

  if (!isInRange(entity, target, PLACE_RADIUS)) {
    if (world.entities.optGet(entity.id, "destination") == null) {
      world.entities.add(
        entity.id,
        "destination",
        destinationFor(entity, target, PLACE_RADIUS)
      );
    }

    return { done: false, changed: false };
  }

  if (held.count > 1) held.count--;
  else inventory[itemId] = undefined;
  placeable.place(world, target.copy());
  return { done: true };
};

const taskRunners: TaskRunners = {
  gatherTile: gatherTileTask,
  gatherEntity: gatherEntityTask,
  gatherStructure: gatherStructureTask,
  dropInventory: dropInventoryTask,
  placeItem: placeItemTask,
};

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
    const result = taskRunners[task.type]({
      entity,
      task: task as never,
      world,
      time,
    });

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
