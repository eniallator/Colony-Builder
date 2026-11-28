import {
  addItemToInventory,
  dropInventory,
  regionIdsToWorldPos,
  TASK_DURATION,
  TASK_RADIUS,
  type DropInventory,
  type EntityType,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Item,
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

/** Whether `task` can be carried out: gathering needs a target that drops something. */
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

    default:
      return checkExhausted(task);
  }
};

const tickTimer = (
  task: { endsAt: number | undefined },
  inRange: boolean,
  now: number
): { done: boolean; changed: boolean } => {
  if (!inRange) {
    const changed = task.endsAt != null;
    task.endsAt = undefined;
    return { done: false, changed };
  }

  if (task.endsAt == null) {
    task.endsAt = now + TASK_DURATION;
    return { done: false, changed: true };
  }

  return { done: now >= task.endsAt, changed: false };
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
      addItemToInventory(entity.inventory, gatheredItem());
    }
    return { done: true, cleanTask: { ...task, endsAt: undefined } };
  } else return { done: false, changed };
};

const gatherEntityTask: TaskRunner<GatherEntity> = ctx => {
  const { entity, task, world, time } = ctx;
  const srcDest = world.entities.optGet(entity.id, "destination");
  const targetPos = world.entities.optGet(task.id, "position");
  if (targetPos == null) return { done: true, cleanTask: null };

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

  const { done, changed } = tickTimer(task, inRange, time.now);
  const targetType = world.entities.optGet(task.id, "type");
  const gatheredItem = targetType != null ? entityDrops[targetType] : null;

  if (done) {
    if (gatheredItem != null) {
      addItemToInventory(entity.inventory, gatheredItem());
    }
    world.entities.despawn(task.id);
    return { done: true, cleanTask: { ...task, endsAt: undefined } };
  } else return { done: false, changed };
};

const gatherStructureTask: TaskRunner<GatherStructure> = ctx => {
  const { entity, task, world, time } = ctx;
  const structure = world.structures.optGetStructure(
    task.regionId,
    task.subRegionId
  );
  if (structure == null) return { done: true, cleanTask: null };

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
      addItemToInventory(entity.inventory, gatheredItem());
    }
    world.structures.deleteStructure(task.regionId, task.subRegionId);
    return { done: true, cleanTask: null };
  } else return { done: false, changed };
};

const dropInventoryTask: TaskRunner<DropInventory> = ctx => {
  const { entity, task, world } = ctx;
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

  if (Object.keys(entity.inventory).length > 0) {
    dropInventory(entity.inventory, task.target, world);
  }
  return { done: true, cleanTask: task };
};

const taskRunners: TaskRunners = {
  gatherTile: gatherTileTask,
  gatherEntity: gatherEntityTask,
  gatherStructure: gatherStructureTask,
  dropInventory: dropInventoryTask,
};

export const taskSystem: ServerSystem = ({ world, time }) => {
  for (const id of world.entities.query("taskList", "inventory", "position")) {
    // Gone if another entity gathered it earlier in this tick.
    const taskList = world.entities.optGet(id, "taskList");
    if (taskList == null) continue;
    const entity: EntityParams = {
      id,
      position: world.entities.get(id, "position"),
      inventory: world.entities.get(id, "inventory"),
    };

    const first = taskList.tasks[0];
    if (first == null) continue;
    const result = taskRunners[first.type]({
      entity,
      task: first as never,
      world,
      time,
    });

    // Components are only tracked as changed when re-added
    if (result.done) {
      taskList.tasks.shift();
      if (taskList.repeat && result.cleanTask != null) {
        taskList.tasks.push(result.cleanTask);
      }
      world.entities.add(id, "taskList", taskList);
      world.entities.add(id, "inventory", entity.inventory);
    } else if (result.changed) {
      world.entities.add(id, "taskList", taskList);
    }
  }
};
