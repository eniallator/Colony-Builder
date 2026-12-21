import {
  addItemToInventory,
  conveyorLengthToTiles,
  dropInventory,
  facingToVec,
  getDataConfig,
  getRecipe,
  moveItems,
  type EntityId,
  type EntityRef,
  type GameRef,
  type Gather,
  type Pos,
  type Structure,
  type StructureRef,
  type TileRef,
  type World,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";

import {
  approach,
  centreOf,
  collect,
  destinationFor,
  rollDrop,
  tickTimer,
} from "../helpers.ts";
import type { TaskRunner, TaskRunnerCtx } from "../types.ts";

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

// A target which is there to be gathered.
interface Gathering {
  position: Pos;
  // Left out, it takes the usual time.
  duration?: number | undefined;
  // Whether it is followed as it moves.
  follows?: boolean;
  // Puts what it gives in the gatherer's hands, and takes it from the world.
  take(): void;
}

// How one kind of target is gathered. Declared as methods, so a gatherer for
// one kind serves as one for any.
interface Gatherer<T extends GameRef = GameRef> {
  validate(world: World, target: T, gatherer: EntityId): boolean;
  // Null if there is nothing to gather.
  find(ctx: TaskRunnerCtx<Gather>, target: T): Gathering | null;
}

const tileGatherer: Gatherer<TileRef> = {
  validate: (world, { pos }) => {
    const tile = world.terrain.optTileAt(pos);
    return tile != null && getDataConfig().drops.tiles[tile] != null;
  },

  find: ({ entity, world }, { pos }) => {
    const position = centreOf(pos);
    return {
      position,
      take: () => {
        const tile = world.terrain.optTileAt(pos);
        const drops =
          tile != null ? getDataConfig().drops.tiles[tile] : undefined;
        if (drops != null) {
          collect(entity, position, world, into => {
            for (const drop of drops) addItemToInventory(into, rollDrop(drop));
          });
        }
      },
    };
  },
};

const structureGatherer: Gatherer<StructureRef> = {
  validate: (world, { regionId, subTileId }) => {
    const structure = world.structures.optGetStructure(regionId, subTileId);
    return (
      structure != null &&
      getDataConfig().drops.structures[structure.type] != null
    );
  },

  find: ({ entity, world, time }, target) => {
    const structure = world.structures.optGetStructure(
      target.regionId,
      target.subTileId
    );
    // What is still growing gives nothing yet.
    if (
      structure == null ||
      (structure.type !== "conveyor" &&
        (structure.data?.growthEndsAt ?? 0) > time.now)
    ) {
      return null;
    }

    const position = structure.worldPos;
    return {
      position,
      // A belt comes apart at once.
      duration: structure.type === "conveyor" ? 0 : undefined,
      take: () => {
        // A belt takes the ones joined to it, and gives for every tile.
        const belts =
          structure.type === "conveyor"
            ? beltRun(world, { ...structure, ...target })
            : undefined;
        const tiles =
          belts?.reduce(
            (total, { data }) => total + conveyorLengthToTiles(data.length),
            0
          ) ?? 1;

        const drops = getDataConfig().drops.structures[structure.type];
        if (drops != null) {
          collect(entity, position, world, into => {
            for (const drop of drops) {
              const item = rollDrop(drop);
              addItemToInventory(into, { ...item, count: item.count * tiles });
            }
          });
        }
        for (const part of belts ?? [target]) {
          world.structures.deleteStructure(part.regionId, part.subTileId);
        }
      },
    };
  },
};

const entityGatherer: Gatherer<EntityRef> = {
  validate: (world, { id }, gatherer) => {
    const type = world.entities.optGet(id, "type");
    return (
      id !== gatherer &&
      type != null &&
      getDataConfig().drops.entities[type] != null
    );
  },

  find: ({ entity, world }, { id }) => {
    const position = world.entities.optGet(id, "position");
    if (position == null) return null;

    return {
      position,
      // Entities are picked up instantly.
      duration: 0,
      follows: true,
      take: () => {
        const type = world.entities.optGet(id, "type");
        const drops =
          type != null ? getDataConfig().drops.entities[type] : undefined;
        collect(entity, position, world, into => {
          for (const drop of drops ?? []) {
            addItemToInventory(into, rollDrop(drop));
          }
          // Whatever it was holding comes with it.
          const held = world.entities.optGet(id, "inventory");
          if (held != null) {
            moveItems(held, into);
            // What there is no room for is left on the ground.
            dropInventory(held, position, world, entity.id);
          }
          // So does the work under way on it.
          const process = world.entities.optGet(id, "process");
          if (process?.type === "crafting") {
            for (const item of getRecipe(process.recipe).inputs) {
              addItemToInventory(into, item);
            }
          }
        });
        world.entities.despawn(id);
      },
    };
  },
};

// A gatherer for each kind of target, under its domain.
const gatherers: Record<GameRef["domain"], Gatherer> = {
  tile: tileGatherer,
  structure: structureGatherer,
  entity: entityGatherer,
} satisfies {
  [D in GameRef["domain"]]: Gatherer<Extract<GameRef, { domain: D }>>;
};

export const gatherRunner: TaskRunner<Gather> = {
  validate: ({ world, id, task }) =>
    gatherers[task.target.domain].validate(world, task.target, id),

  run: ctx => {
    const { entity, task, world, time } = ctx;
    const found = gatherers[task.target.domain].find(ctx, task.target);
    if (found == null) return { done: true };

    const { position, duration, follows } = found;
    const inRange = approach(world, entity, position);
    // A destination which the target has moved away from is replaced.
    const destination = world.entities.optGet(entity.id, "destination");
    if (
      follows === true &&
      !inRange &&
      destination != null &&
      vector.sqrDistTo(destination, position) >
        getDataConfig().tasks.radius ** 2
    ) {
      world.entities.add(
        entity.id,
        "destination",
        destinationFor(entity, position)
      );
    }

    const result = tickTimer(task, inRange, time.now, duration);
    if (result.done) found.take();
    return result;
  },
};
