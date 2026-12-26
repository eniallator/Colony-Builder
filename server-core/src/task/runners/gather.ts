import {
  addItemToInventory,
  conduitLengthToTiles,
  dropInventory,
  encConduitType,
  facingToVec,
  getRecipe,
  getWorldConfig,
  isSameSpot,
  moveItems,
  outsideOf,
  portAtSpot,
  portSpotsOf,
  type ConduitType,
  type EntityId,
  type EntityRef,
  type GameRef,
  type Gather,
  type PortRef,
  type PortSpot,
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

type Conduit = Extract<Structure, { type: ConduitType }> & StructureRef;

// The conduits of its type joined end to end with `conduit`, in the line it
// runs in, itself included.
const conduitRun = (world: World, conduit: Conduit): Conduit[] => {
  const axis = facingToVec[conduit.data.facing][0] !== 0 ? 0 : 1;

  // The one which carries on from `from`, going the way `direction` says.
  const nextAfter = (from: Conduit, direction: 1 | -1): Conduit | null => {
    const reach = conduitLengthToTiles(from.data.length) / 2 + 0.5;
    const next = world.structures.structureAt(
      vector.with(from.worldPos, axis, from.worldPos[axis] + direction * reach),
      conduit.type
    );
    return next != null && facingToVec[next.data.facing][axis] !== 0
      ? next
      : null;
  };

  const goingTo = (direction: 1 | -1): Conduit[] => {
    const found: Conduit[] = [];
    for (
      let next = nextAfter(conduit, direction);
      next != null;
      next = nextAfter(next, direction)
    ) {
      found.push(next);
    }
    return found;
  };

  return [conduit, ...goingTo(-1), ...goingTo(1)];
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
    return tile != null && getWorldConfig().drops.tiles[tile] != null;
  },

  find: ({ entity, world }, { pos }) => {
    const position = centreOf(pos);
    return {
      position,
      take: () => {
        const tile = world.terrain.optTileAt(pos);
        const drops =
          tile != null ? getWorldConfig().drops.tiles[tile] : undefined;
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
      getWorldConfig().drops.structures[structure.type] != null
    );
  },

  find: ({ entity, world, time }, target) => {
    const structure = world.structures.optGetStructure(
      target.regionId,
      target.subTileId
    );
    if (structure == null) return null;

    // What is still growing gives nothing yet.
    const { data } = structure;
    if (
      data != null &&
      "growthEndsAt" in data &&
      data.growthEndsAt > time.now
    ) {
      return null;
    }

    const conduit = encConduitType.guard(structure.type)
      ? ({ ...structure, ...target } as Conduit)
      : undefined;
    const position = structure.worldPos;
    return {
      position,
      // A conduit comes apart at once.
      duration: conduit != null ? 0 : undefined,
      take: () => {
        // A conduit takes the ones joined to it, and gives for every tile.
        const run = conduit != null ? conduitRun(world, conduit) : undefined;
        const tiles =
          run?.reduce(
            (total, { data }) => total + conduitLengthToTiles(data.length),
            0
          ) ?? 1;

        const drops = getWorldConfig().drops.structures[structure.type];
        if (drops != null) {
          collect(entity, position, world, into => {
            for (const drop of drops) {
              const item = rollDrop(drop);
              addItemToInventory(into, { ...item, count: item.count * tiles });
            }
          });
        }
        for (const part of run ?? [target]) {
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
      getWorldConfig().drops.entities[type] != null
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
          type != null ? getWorldConfig().drops.entities[type] : undefined;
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

// The port of the building `id` at `spot`, if one is there.
const portOn = (world: World, id: EntityId, spot: PortSpot) => {
  const ports = world.entities.optGet(id, "ports");
  return ports == null
    ? undefined
    : portSpotsOf(ports).find(port => isSameSpot(port.spot, spot));
};

const portGatherer: Gatherer<PortRef> = {
  validate: (world, { id, spot }) => portOn(world, id, spot) != null,

  find: ({ entity, world }, { id, spot }) => {
    const port = portOn(world, id, spot);
    if (port == null) return null;

    const position = outsideOf(
      portAtSpot(
        world.entities.get(id, "position"),
        world.entities.get(id, "bounds"),
        spot,
        port.kind
      )
    );
    return {
      position,
      // A port comes off at once.
      duration: 0,
      take: () => {
        const drops = getWorldConfig().drops.ports[port.kind];
        if (drops != null) {
          collect(entity, position, world, into => {
            for (const drop of drops) addItemToInventory(into, rollDrop(drop));
          });
        }
        const { inputs, output } = world.entities.get(id, "ports");
        world.entities.add(
          id,
          "ports",
          port.kind === "output"
            ? { inputs }
            : {
                inputs: inputs.filter(other => !isSameSpot(other, spot)),
                output,
              }
        );
      },
    };
  },
};

// A gatherer for each kind of target, under its domain.
const gatherers: Record<GameRef["domain"], Gatherer> = {
  tile: tileGatherer,
  structure: structureGatherer,
  entity: entityGatherer,
  port: portGatherer,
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
        getWorldConfig().tasks.radius ** 2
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
