import {
  addItemToInventory,
  conveyorLengthToTiles,
  dropInventory,
  facingToVec,
  getDataConfig,
  getRecipe,
  moveItems,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Structure,
  type StructureRef,
  type World,
} from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import {
  approach,
  centreOf,
  collect,
  destinationFor,
  isInRange,
  rollDrop,
  tickTimer,
} from "../helpers.ts";
import type { TaskRunner } from "../types.ts";

export const gatherTileRunner: TaskRunner<GatherTile> = {
  validate: ({ world, task }) => {
    const tile = world.terrain.optTileAt(task.target);
    return tile != null && getDataConfig().drops.tiles.has(tile);
  },

  run: ({ entity, task, world, time }) => {
    // The target is wherever the tile was clicked.
    const centre = pipe(task.target, vector.floor, centreOf);
    const inRange = approach(world, entity, centre);

    const result = tickTimer(task, inRange, time.now);
    const targetTile = world.terrain.optTileAt(task.target);
    const drop =
      targetTile != null ? getDataConfig().drops.tiles.get(targetTile) : null;

    if (result.done && drop != null) {
      collect(entity, centre, world, into => {
        addItemToInventory(into, rollDrop(drop));
      });
    }
    return result;
  },
};

type Belt = Extract<Structure, { type: "conveyor" }> & StructureRef;

// The belts joined end to end with `belt`, in the line it runs in, itself included.
const beltRun = (world: World, belt: Belt): Belt[] => {
  const axis = facingToVec[belt.data.facing][0] !== 0 ? 0 : 1;

  // The belt which carries on from `from`, going the way `direction` says.
  const nextAfter = (from: Belt, direction: 1 | -1): Belt | null => {
    const reach = conveyorLengthToTiles(from.data.length) / 2 + 0.5;
    const next = world.structures.structureAt(
      vector.with(from.worldPos, axis, from.worldPos[axis] + direction * reach),
      "conveyor"
    );
    return next != null && facingToVec[next.data.facing][axis] !== 0
      ? next
      : null;
  };

  const goingTo = (direction: 1 | -1): Belt[] => {
    const found: Belt[] = [];
    for (
      let next = nextAfter(belt, direction);
      next != null;
      next = nextAfter(next, direction)
    ) {
      found.push(next);
    }
    return found;
  };

  return [belt, ...goingTo(-1), ...goingTo(1)];
};

export const gatherStructureRunner: TaskRunner<GatherStructure> = {
  validate: ({ world, task }) => {
    const structure = world.structures.optGetStructure(
      task.regionId,
      task.subTileId
    );
    return (
      structure != null && getDataConfig().drops.structures.has(structure.type)
    );
  },

  run: ({ entity, task, world, time }) => {
    const { regionId, subTileId } = task;
    const structure = world.structures.optGetStructure(regionId, subTileId);
    if (structure == null) return { done: true };
    // What is still growing gives nothing yet.
    if (
      structure.type !== "conveyor" &&
      (structure.data?.growthEndsAt ?? 0) > time.now
    ) {
      return { done: true };
    }

    const position = structure.worldPos;
    const inRange = approach(world, entity, position);

    // A belt comes apart at once.
    const result = tickTimer(
      task,
      inRange,
      time.now,
      structure.type === "conveyor" ? 0 : undefined
    );
    const drop = getDataConfig().drops.structures.get(structure.type);

    if (result.done) {
      // A belt takes the ones joined to it, and gives for every tile.
      const belts =
        structure.type === "conveyor"
          ? beltRun(world, { ...structure, regionId, subTileId })
          : undefined;
      const tiles =
        belts?.reduce(
          (total, { data }) => total + conveyorLengthToTiles(data.length),
          0
        ) ?? 1;

      if (drop != null) {
        collect(entity, position, world, into => {
          const item = rollDrop(drop);
          addItemToInventory(into, { ...item, count: item.count * tiles });
        });
      }
      for (const part of belts ?? [task]) {
        world.structures.deleteStructure(part.regionId, part.subTileId);
      }
    }
    return result;
  },
};

export const gatherEntityRunner: TaskRunner<GatherEntity> = {
  validate: ({ world, id, task }) => {
    const type = world.entities.optGet(task.id, "type");
    return (
      task.id !== id && type != null && getDataConfig().drops.entities.has(type)
    );
  },

  run: ({ entity, task, world, time }) => {
    const srcDest = world.entities.optGet(entity.id, "destination");
    const targetPos = world.entities.optGet(task.id, "position");
    if (targetPos == null) return { done: true };

    const { tasks } = getDataConfig();
    const inRange = isInRange(entity, targetPos);
    if (
      !inRange &&
      (srcDest == null ||
        vector.sqrDistTo(srcDest, targetPos) > tasks.radius ** 2)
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
      targetType != null
        ? getDataConfig().drops.entities.get(targetType)
        : null;

    if (result.done) {
      collect(entity, targetPos, world, into => {
        if (drop != null) addItemToInventory(into, rollDrop(drop));
        // Whatever it was holding comes with it.
        const held = world.entities.optGet(task.id, "inventory");
        if (held != null) {
          moveItems(held, into);
          // What there is no room for is left on the ground.
          dropInventory(held, targetPos, world, entity.id);
        }
        // So does the work under way on it.
        const process = world.entities.optGet(task.id, "process");
        if (process?.type === "crafting") {
          for (const item of getRecipe(process.recipe).inputs) {
            addItemToInventory(into, item);
          }
        }
      });
      world.entities.despawn(task.id);
    }
    return result;
  },
};
