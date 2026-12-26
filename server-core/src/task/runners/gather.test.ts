import {
  conduitTypes,
  encPlantType,
  getRecipe,
  getWorldConfig,
  itemTypes,
  outsideOf,
  portAtSpot,
  regionPosToId,
  setWorldConfig,
  tiles,
  tileToId,
  unsafeBounds,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  worldToTilePos,
  type BuildingPorts,
  type ConduitType,
  type EntityId,
  type Facing,
  type Gather,
  type Inventory,
  type ItemType,
  type PortSpot,
  type Pos,
  type Task,
  type Tile,
} from "@colony-builder/shared";
import {
  droppedItems,
  findRecipeId,
  taskContext,
} from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { typedKeys, typedToEntries } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { TaskValidatorCtx } from "../types.ts";
import { gatherRunner } from "./gather.ts";

const config = getWorldConfig();
const { drops, tasks } = config;

// Has nothing of one kind give anything.
const withoutDrops = (kind: keyof typeof drops) => {
  setWorldConfig({ ...config, drops: { ...drops, [kind]: {} } });
};

const target: Pos = [5.5, 5.5];
const far: Pos = [0, 0];

const tileTask = (point: Pos = target): Gather => ({
  type: "gather",
  target: { domain: "tile", pos: worldToTilePos(point) },
  endsAt: undefined,
});

const structureTask = (at: Pos = target): Gather => {
  const [regionId, subTileId] = worldPosToRegionIds(at);
  return {
    type: "gather",
    target: { domain: "structure", regionId, subTileId },
    endsAt: undefined,
  };
};

const entityTask = (id: EntityId): Gather => ({
  type: "gather",
  target: { domain: "entity", id },
  endsAt: undefined,
});

describe("gathering a sown plant", () => {
  it("is over at once, leaving it, while it is still growing", () => {
    const world = new World();
    const now = 1;
    world.structures.addStructureAt(target, {
      type: "tree",
      data: { growthEndsAt: now + 1 },
    });
    const [regionId, subTileId] = worldPosToRegionIds(target);
    const gatherer = world.entities.spawn({ position: target });
    const result = gatherRunner.run(
      taskContext(world, gatherer, structureTask(), now)
    );

    expect(result).toEqual({ done: true });
    expect(
      world.structures.optGetStructure(regionId, subTileId)
    ).not.toBeNull();
  });
});

// What is gathered from, and what each gives.
const [dropTile, tileDrops] =
  typedToEntries(drops.tiles as Required<typeof drops.tiles>)[0] ??
  raise(new Error("No tile drops anything"));
const [tileDrop = raise(new Error("A tile drops nothing"))] = tileDrops;
const [entityType, entityDrops] =
  typedToEntries(drops.entities as Required<typeof drops.entities>)[0] ??
  raise(new Error("No entity drops anything"));
const [entityDrop = raise(new Error("An entity drops nothing"))] = entityDrops;
const structureType =
  typedKeys(drops.structures).find(encPlantType.guard) ??
  raise(new Error("No plant drops anything"));
const [structureDrop = raise(new Error("A structure drops nothing"))] =
  drops.structures[structureType] ?? [];

// A drop of exactly `value` of an item.
const constantDrop = (type: ItemType, value: number) => ({
  type,
  count: { type: "constant" as const, value },
});

// Items which no drop gives.
const [
  itemA = raise(new Error("No item to spare")),
  itemB = raise(new Error("No second item to spare")),
] = itemTypes.filter(tpe => tpe !== entityDrop.type && tpe !== tileDrop.type);

afterEach(() => {
  vi.restoreAllMocks();
  setWorldConfig(config);
});

const countOf = (inventory: Inventory | undefined, item: ItemType) =>
  inventory?.items[item]?.count ?? 0;

// How much of the item lies on the ground, however it is split up.
const onGround = (world: World, item: ItemType) =>
  droppedItems(world).reduce((sum, held) => sum + countOf(held, item), 0);

const worldWithTile = (tile: Tile) => {
  const world = new World();
  world.terrain.add(
    regionPosToId(unsafeRegionPos([0, 0])),
    Array.from({ length: getWorldConfig().world.regionSideLength ** 2 }, () =>
      tileToId(tile)
    )
  );
  return world;
};

const expectWithinReach = (destination: Pos, point: Pos) => {
  expect(vector.distTo(destination, point)).toBeCloseTo(tasks.radius, 2);
  expect(vector.distTo(destination, point)).toBeLessThan(tasks.radius);
};

// The middle of the tile `target` is on, which is what a tile is approached at.
const tileMiddle = vector.add(vector.floor(target), 0.5);

// An entity at `at`, with an empty inventory unless `held` is given.
const actorAt = (
  world: World,
  at: Pos,
  held: Inventory | undefined = { items: {} }
): EntityId => world.entities.spawn({ position: at, inventory: held });

// An id no entity in these worlds is given.
const nobody = unsafeEntityId(1000);

// Whether an entity may queue the task for the first time.
const asked = <T extends Task>(world: World, task: T, id: EntityId = nobody) =>
  ({ world, id, task, repeat: false }) satisfies TaskValidatorCtx<T>;

describe("gatherRunner.validate, on a tile", () => {
  const task = tileTask();
  const withTile = (tile: Tile | undefined) => {
    const world = new World();
    vi.spyOn(world.terrain, "optTileAt").mockReturnValue(tile);
    return world;
  };

  it("is allowed for a tile that drops something", () => {
    expect(gatherRunner.validate(asked(withTile(dropTile), task))).toBe(true);
  });

  it("is refused for a tile that drops nothing", () => {
    const barren =
      tiles.find(tile => drops.tiles[tile] == null) ??
      raise(new Error("Every tile drops something"));

    expect(gatherRunner.validate(asked(withTile(barren), task))).toBe(false);
  });

  it("is refused for terrain which isn't loaded", () => {
    expect(gatherRunner.validate(asked(withTile(undefined), task))).toBe(false);
  });
});

describe("gatherRunner.validate, on a structure", () => {
  const task = structureTask();
  const withStructure = () => {
    const world = new World();
    world.structures.addStructureAt(target, { type: structureType });
    return world;
  };

  it("is refused where there is no structure", () => {
    expect(gatherRunner.validate(asked(new World(), task))).toBe(false);
  });

  it("is allowed for a structure that drops something", () => {
    expect(gatherRunner.validate(asked(withStructure(), task))).toBe(true);
  });

  it("is refused for a structure that drops nothing", () => {
    const world = withStructure();
    withoutDrops("structures");

    expect(gatherRunner.validate(asked(world, task))).toBe(false);
  });
});

describe("gatherRunner.validate, on an entity", () => {
  const withTarget = () => {
    const world = new World();
    const id = world.entities.spawn({ position: target, type: entityType });
    return { world, id };
  };

  it("is allowed for an entity of a type that drops something", () => {
    const { world, id } = withTarget();

    expect(gatherRunner.validate(asked(world, entityTask(id)))).toBe(true);
  });

  it("is refused for a type that drops nothing", () => {
    const { world, id } = withTarget();
    withoutDrops("entities");

    expect(gatherRunner.validate(asked(world, entityTask(id)))).toBe(false);
  });

  it("is refused for an entity which has gone", () => {
    expect(gatherRunner.validate(asked(new World(), entityTask(nobody)))).toBe(
      false
    );
  });

  it("is refused for gathering itself", () => {
    const { world, id } = withTarget();

    expect(gatherRunner.validate(asked(world, entityTask(id), id))).toBe(false);
  });
});

describe("gatherRunner.run, on a tile", () => {
  it("sends the entity to within reach of the middle", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, far);

    const result = gatherRunner.run(taskContext(world, id, tileTask()));

    expect(result.done).toBe(false);
    expectWithinReach(world.entities.get(id, "destination"), tileMiddle);
  });

  it("does not set a new destination while one is pending", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, far);
    const pending: Pos = [1, 1];
    world.entities.add(id, "destination", pending);

    gatherRunner.run(taskContext(world, id, tileTask()));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("starts the timer in reach without gathering early", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = tileTask();

    const result = gatherRunner.run(taskContext(world, id, task, 1));

    expect(result).toEqual({ done: false, changed: true });
    expect(task.endsAt).toBe(1 + tasks.duration);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("gathers once the duration has elapsed, and not before", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = tileTask();
    gatherRunner.run(taskContext(world, id, task, 0));

    const early = gatherRunner.run(
      taskContext(world, id, task, tasks.duration / 2)
    );
    expect(early.done).toBe(false);
    expect(countOf(world.entities.get(id, "inventory"), tileDrop.type)).toBe(0);

    const result = gatherRunner.run(
      taskContext(world, id, task, tasks.duration)
    );

    expect(result.done).toBe(true);
    expect(
      countOf(world.entities.get(id, "inventory"), tileDrop.type)
    ).toBeGreaterThan(0);
  });

  it("gives every item the tile drops", () => {
    setWorldConfig({
      ...config,
      drops: {
        ...drops,
        tiles: {
          ...drops.tiles,
          [dropTile]: [constantDrop(itemA, 2), constantDrop(itemB, 3)],
        },
      },
    });
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = tileTask();
    gatherRunner.run(taskContext(world, id, task, 0));

    gatherRunner.run(taskContext(world, id, task, tasks.duration));

    const inventory = world.entities.get(id, "inventory");
    expect(countOf(inventory, itemA)).toBe(2);
    expect(countOf(inventory, itemB)).toBe(3);
  });

  it("drops what it gathers on the ground without an inventory", () => {
    const world = worldWithTile(dropTile);
    const id = world.entities.spawn({ position: tileMiddle });
    const task = tileTask();
    gatherRunner.run(taskContext(world, id, task, 0));

    gatherRunner.run(taskContext(world, id, task, tasks.duration));

    const [dropped, ...others] = droppedItems(world);
    expect(others).toEqual([]);
    expect(countOf(dropped, tileDrop.type)).toBeGreaterThan(0);
    expect(world.entities.optGet(id, "inventory")).toBeUndefined();
  });

  it("restarts the timer when the entity leaves reach", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = tileTask();
    gatherRunner.run(taskContext(world, id, task, 1));

    world.entities.add(id, "position", far);
    const result = gatherRunner.run(taskContext(world, id, task, 2));

    expect(result).toEqual({ done: false, changed: true });
    expect(task.endsAt).toBeUndefined();
  });

  it("gathers nothing from a tile that drops nothing", () => {
    const barren =
      tiles.find(tile => drops.tiles[tile] == null) ??
      raise(new Error("Every tile drops something"));
    const world = worldWithTile(barren);
    const id = actorAt(world, tileMiddle);
    const task = tileTask();
    gatherRunner.run(taskContext(world, id, task, 0));

    const result = gatherRunner.run(
      taskContext(world, id, task, tasks.duration)
    );

    expect(result.done).toBe(true);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });

  it("gathers nothing while the target terrain is unloaded", () => {
    const world = new World();
    const id = actorAt(world, tileMiddle);
    const task = tileTask();
    gatherRunner.run(taskContext(world, id, task, 0));

    gatherRunner.run(taskContext(world, id, task, tasks.duration));

    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });
});

describe("gatherRunner.run, on a structure", () => {
  // A structure at `at`, and the task that gathers it.
  const withStructure = (at: Pos = [30, 40]) => {
    const world = new World();
    world.structures.addStructureAt(at, { type: structureType });
    const [regionId, subTileId] = worldPosToRegionIds(at);
    const task = structureTask(at);
    const structure = () =>
      world.structures.optGetStructure(regionId, subTileId);
    return { world, task, structure };
  };

  it.each<[Pos]>([[[30, 40]], [[30.5, 40.5]], [[30.9375, 40.0625]]])(
    "sends the entity to within reach of a structure at %j",
    at => {
      const { world, task, structure } = withStructure(at);
      const id = actorAt(world, far);

      gatherRunner.run(taskContext(world, id, task));

      expectWithinReach(
        world.entities.get(id, "destination"),
        structure()?.worldPos ?? raise(new Error("No structure"))
      );
    }
  );

  it("does not set a new destination while one is pending", () => {
    const { world, task } = withStructure();
    const id = actorAt(world, far);
    const pending: Pos = [1, 1];
    world.entities.add(id, "destination", pending);

    gatherRunner.run(taskContext(world, id, task));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("starts the timer in reach without gathering early", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);

    const result = gatherRunner.run(taskContext(world, id, task, 1));

    expect(result.done).toBe(false);
    expect(task.endsAt).toBe(1 + tasks.duration);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    expect(structure()).toBeDefined();
  });

  it("gathers what it drops, removing the structure, once the duration has elapsed", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);
    gatherRunner.run(taskContext(world, id, task, 0));

    const result = gatherRunner.run(
      taskContext(world, id, task, tasks.duration)
    );

    expect(result.done).toBe(true);
    expect(
      countOf(world.entities.get(id, "inventory"), structureDrop.type)
    ).toBeGreaterThan(0);
    expect(structure()).toBeUndefined();
  });

  it("gathers every item the structure drops", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);
    setWorldConfig({
      ...config,
      drops: {
        ...drops,
        structures: {
          ...drops.structures,
          [structureType]: [constantDrop(itemA, 2), constantDrop(itemB, 3)],
        },
      },
    });
    gatherRunner.run(taskContext(world, id, task, 0));

    gatherRunner.run(taskContext(world, id, task, tasks.duration));

    const inventory = world.entities.get(id, "inventory");
    expect(countOf(inventory, itemA)).toBe(2);
    expect(countOf(inventory, itemB)).toBe(3);
  });

  it("gathers nothing from a structure that drops nothing", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);
    withoutDrops("structures");
    gatherRunner.run(taskContext(world, id, task, 0));

    gatherRunner.run(taskContext(world, id, task, tasks.duration));

    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });

  it("is done at once when the structure no longer exists", () => {
    const { task } = withStructure();
    const world = new World();
    const id = actorAt(world, far);

    const result = gatherRunner.run(taskContext(world, id, task));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });
});

describe.each(conduitTypes)("gatherRunner.run, on a %s", conduit => {
  const { subTileSideLength } = getWorldConfig().world;
  const [conduitDrop = raise(new Error("A conduit drops nothing"))] =
    drops.structures[conduit] ?? [];
  // What each tile of a conduit gives.
  const perTile =
    conduitDrop.count.type === "constant"
      ? conduitDrop.count.value
      : raise(new Error("A conduit gives a different count each time"));

  // A conduit of `tiles` tiles, centred at `at`.
  const lay = (
    world: World,
    at: Pos,
    facing: Facing,
    tiles = 1,
    type: ConduitType = conduit
  ) => {
    world.structures.addStructureAt(at, {
      type,
      data: { facing, length: tiles * subTileSideLength },
    });
  };
  const isLaid = (world: World, at: Pos) =>
    world.structures.structureAt(at) != null;

  // Has an entity beside the conduit at `at` gather it, with the time it takes.
  const gatherAt = (world: World, at: Pos) => {
    const id = actorAt(world, at);
    const result = gatherRunner.run(
      taskContext(world, id, structureTask(at), 1)
    );
    return { id, result };
  };

  it("comes apart at once", () => {
    const world = new World();
    lay(world, [30.5, 40.5], "right");

    const { id, result } = gatherAt(world, [30.5, 40.5]);

    expect(result.done).toBe(true);
    expect(isLaid(world, [30.5, 40.5])).toBe(false);
    expect(countOf(world.entities.get(id, "inventory"), conduitDrop.type)).toBe(
      perTile
    );
  });

  it("leaves a conduit of another type in its line", () => {
    const other =
      conduitTypes.find(type => type !== conduit) ??
      raise(new Error("Only one type of conduit exists"));
    const world = new World();
    lay(world, [30.5, 40.5], "right");
    lay(world, [31.5, 40.5], "right", 1, other);

    gatherAt(world, [30.5, 40.5]);

    expect(isLaid(world, [30.5, 40.5])).toBe(false);
    expect(isLaid(world, [31.5, 40.5])).toBe(true);
  });

  it("takes those joined to it in its line, whichever way they face", () => {
    const world = new World();
    lay(world, [30.5, 40.5], "right");
    lay(world, [31.5, 40.5], "left");
    lay(world, [32.5, 40.5], "right");

    const { id } = gatherAt(world, [31.5, 40.5]);

    for (const x of [30.5, 31.5, 32.5]) {
      expect(isLaid(world, [x, 40.5])).toBe(false);
    }
    expect(countOf(world.entities.get(id, "inventory"), conduitDrop.type)).toBe(
      3 * perTile
    );
  });

  it("follows a line which runs up and down", () => {
    const world = new World();
    lay(world, [30.5, 40.5], "down");
    lay(world, [30.5, 41.5], "down");
    lay(world, [30.5, 42.5], "up");

    const { id } = gatherAt(world, [30.5, 41.5]);

    for (const y of [40.5, 41.5, 42.5]) {
      expect(isLaid(world, [30.5, y])).toBe(false);
    }
    expect(countOf(world.entities.get(id, "inventory"), conduitDrop.type)).toBe(
      3 * perTile
    );
  });

  it("gives for every tile of the longer pieces", () => {
    const world = new World();
    lay(world, [29.5, 40.5], "right");
    lay(world, [31.5, 40.5], "right", 3);
    lay(world, [33.5, 40.5], "right");

    const { id } = gatherAt(world, [31.5, 40.5]);

    expect(isLaid(world, [29.5, 40.5])).toBe(false);
    expect(isLaid(world, [33.5, 40.5])).toBe(false);
    expect(countOf(world.entities.get(id, "inventory"), conduitDrop.type)).toBe(
      5 * perTile
    );
  });

  it("leaves those past a gap", () => {
    const world = new World();
    lay(world, [30.5, 40.5], "right");
    lay(world, [31.5, 40.5], "right");
    lay(world, [33.5, 40.5], "right");

    const { id } = gatherAt(world, [30.5, 40.5]);

    expect(isLaid(world, [31.5, 40.5])).toBe(false);
    expect(isLaid(world, [33.5, 40.5])).toBe(true);
    expect(countOf(world.entities.get(id, "inventory"), conduitDrop.type)).toBe(
      2 * perTile
    );
  });

  it("leaves those which turn off its line", () => {
    const world = new World();
    lay(world, [29.5, 40.5], "up");
    lay(world, [30.5, 40.5], "right");
    lay(world, [31.5, 40.5], "right");
    lay(world, [32.5, 40.5], "down");

    gatherAt(world, [30.5, 40.5]);

    expect(isLaid(world, [30.5, 40.5])).toBe(false);
    expect(isLaid(world, [31.5, 40.5])).toBe(false);
    expect(isLaid(world, [29.5, 40.5])).toBe(true);
    expect(isLaid(world, [32.5, 40.5])).toBe(true);
  });
});

describe("gatherRunner.run, on an entity", () => {
  // A gatherer at `from`, and an entity of a gatherable type at the target.
  const pair = (from: Pos, gatherer?: Inventory) => {
    const world = new World();
    const gathererId =
      gatherer == null ? actorAt(world, from) : actorAt(world, from, gatherer);
    const gathered = world.entities.spawn({
      position: target,
      type: entityType,
    });
    const task = entityTask(gathered);
    return { world, gatherer: gathererId, gathered, task };
  };

  it("sends the entity to within reach of the target's position", () => {
    const { world, gatherer, task } = pair(far);

    const result = gatherRunner.run(taskContext(world, gatherer, task));

    expect(result.done).toBe(false);
    expectWithinReach(world.entities.get(gatherer, "destination"), target);
  });

  it("keeps its destination while the target stays put", () => {
    const { world, gatherer, task } = pair(far);
    gatherRunner.run(taskContext(world, gatherer, task));
    const destination = world.entities.get(gatherer, "destination");

    gatherRunner.run(taskContext(world, gatherer, task));

    expect(world.entities.get(gatherer, "destination")).toBe(destination);
  });

  it("follows the target once it moves out of reach of the destination", () => {
    const { world, gatherer, gathered, task } = pair(far);
    gatherRunner.run(taskContext(world, gatherer, task));
    const moved: Pos = [20, 20];
    world.entities.add(gathered, "position", moved);

    gatherRunner.run(taskContext(world, gatherer, task));

    expect(
      vector.distTo(world.entities.get(gatherer, "destination"), moved)
    ).toBeLessThan(tasks.radius);
  });

  it("gathers the entity on the first tick in reach, removing it", () => {
    const { world, gatherer, gathered, task } = pair(target);

    const result = gatherRunner.run(taskContext(world, gatherer, task));

    expect(result.done).toBe(true);
    expect(
      countOf(world.entities.get(gatherer, "inventory"), entityDrop.type)
    ).toBeGreaterThan(0);
    expect(world.entities.optGet(gathered, "position")).toBeUndefined();
    expect(world.entities.optGet(gatherer, "destination")).toBeUndefined();
  });

  it("is done at once when the target no longer exists", () => {
    const { world, gatherer, gathered, task } = pair(far);
    world.entities.despawn(gathered);

    const result = gatherRunner.run(taskContext(world, gatherer, task));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(gatherer, "destination")).toBeUndefined();
  });

  it("gathers every item the type drops", () => {
    const { world, gatherer, task } = pair(target);
    setWorldConfig({
      ...config,
      drops: {
        ...drops,
        entities: {
          ...drops.entities,
          [entityType]: [constantDrop(itemA, 2), constantDrop(itemB, 3)],
        },
      },
    });

    gatherRunner.run(taskContext(world, gatherer, task));

    const inventory = world.entities.get(gatherer, "inventory");
    expect(countOf(inventory, itemA)).toBe(2);
    expect(countOf(inventory, itemB)).toBe(3);
  });

  it("gathers nothing from a type which drops nothing", () => {
    const { world, gatherer, gathered, task } = pair(target);
    withoutDrops("entities");

    gatherRunner.run(taskContext(world, gatherer, task));

    expect(world.entities.get(gatherer, "inventory")).toEqual({ items: {} });
    expect(world.entities.optGet(gathered, "position")).toBeUndefined();
  });

  it("gathers nothing from an entity of no type", () => {
    const { world, gatherer } = pair(target);
    const untyped = world.entities.spawn({ position: target });

    gatherRunner.run(taskContext(world, gatherer, entityTask(untyped)));

    expect(world.entities.get(gatherer, "inventory")).toEqual({ items: {} });
    expect(world.entities.optGet(untyped, "position")).toBeUndefined();
  });

  describe("holding items", () => {
    const [countA, countB] = [2, 3];
    const held = { [itemA]: { count: countA }, [itemB]: { count: countB } };
    const loaded = (gatherer?: Inventory) => {
      const pairing = pair(target, gatherer);
      pairing.world.entities.add(pairing.gathered, "inventory", {
        items: structuredClone(held),
      });
      return pairing;
    };

    it("merges the gathered entity's inventory into the gatherer's", () => {
      const { world, gatherer, task } = loaded({
        items: { [itemA]: { count: 1 } },
      });

      gatherRunner.run(taskContext(world, gatherer, task));

      const inventory = world.entities.get(gatherer, "inventory");
      expect(countOf(inventory, itemA)).toBe(3);
      expect(countOf(inventory, itemB)).toBe(3);
    });

    it("leaves on the ground what the gatherer has no room for", () => {
      const { world, gatherer, task } = loaded({
        items: {},
        types: [entityDrop.type],
      });

      gatherRunner.run(taskContext(world, gatherer, task));

      const inventory = world.entities.get(gatherer, "inventory");
      expect(countOf(inventory, itemA) + countOf(inventory, itemB)).toBe(0);
      expect(onGround(world, itemA)).toBe(countA);
      expect(onGround(world, itemB)).toBe(countB);
    });

    it("drops it all on the ground for a gatherer with no inventory", () => {
      const { world, gatherer, task } = loaded();
      world.entities.delete(gatherer, "inventory");

      gatherRunner.run(taskContext(world, gatherer, task));

      expect(world.entities.optGet(gatherer, "inventory")).toBeUndefined();
      expect(onGround(world, itemA)).toBe(countA);
      expect(onGround(world, itemB)).toBe(countB);
      expect(onGround(world, entityDrop.type)).toBeGreaterThan(0);
    });
  });

  it("takes the materials of work under way on it, along with it", () => {
    const { world, gatherer, gathered, task } = pair(target);
    const recipe = findRecipeId();
    world.entities.add(gathered, "process", {
      type: "crafting",
      recipe,
      progress: 0.5,
    });

    gatherRunner.run(taskContext(world, gatherer, task));

    const inventory = world.entities.get(gatherer, "inventory");
    for (const { type, count } of getRecipe(recipe).inputs) {
      expect(countOf(inventory, type)).toBeGreaterThanOrEqual(count);
    }
  });
});

describe("gathering a port", () => {
  const input: PortSpot = { tile: [0, 0], side: "left" };
  const otherInput: PortSpot = { tile: [0, 0], side: "up" };
  const output: PortSpot = { tile: [1, 0], side: "right" };
  const layout: BuildingPorts = { inputs: [input, otherInput], output };

  const setup = (spot: PortSpot, ports: BuildingPorts | undefined) => {
    const world = new World();
    const id = world.entities.spawn({
      position: target,
      bounds: unsafeBounds([2, 2]),
      ...(ports != null && { ports }),
    });
    const task: Gather = {
      type: "gather",
      target: { domain: "port", id, spot },
      endsAt: undefined,
    };
    // Standing beside the port already.
    const gatherer = actorAt(
      world,
      outsideOf(portAtSpot(target, unsafeBounds([2, 2]), spot, "input"))
    );
    return { world, id, task, gatherer };
  };

  const [inputDrop = raise(new Error("An input port drops nothing"))] =
    drops.ports.input ?? [];
  const [outputDrop = raise(new Error("An output port drops nothing"))] =
    drops.ports.output ?? [];

  it("is allowed while the port is there", () => {
    const { world, task, gatherer } = setup(input, layout);

    expect(gatherRunner.validate(asked(world, task, gatherer))).toBe(true);
  });

  it.each([undefined, { inputs: [] }])(
    "is refused, and over, where the ports are %o",
    ports => {
      const { world, task, gatherer } = setup(input, ports);

      expect(gatherRunner.validate(asked(world, task, gatherer))).toBe(false);
      expect(
        gatherRunner.run(taskContext(world, gatherer, task))
      ).toMatchObject({ done: true });
      expect(world.entities.get(gatherer, "inventory")).toEqual({ items: {} });
    }
  );

  it("takes an input off at once, leaving the other ports", () => {
    const { world, id, task, gatherer } = setup(input, layout);

    const result = gatherRunner.run(taskContext(world, gatherer, task));

    expect(result).toMatchObject({ done: true });
    expect(world.entities.get(id, "ports")).toEqual({
      inputs: [otherInput],
      output,
    });
    expect(
      countOf(world.entities.get(gatherer, "inventory"), inputDrop.type)
    ).toBeGreaterThan(0);
  });

  it("takes the output off, leaving the inputs", () => {
    const { world, id, task, gatherer } = setup(output, layout);

    gatherRunner.run(taskContext(world, gatherer, task));

    expect(world.entities.get(id, "ports")).toEqual({
      inputs: [input, otherInput],
    });
    expect(
      countOf(world.entities.get(gatherer, "inventory"), outputDrop.type)
    ).toBeGreaterThan(0);
  });

  it("gives nothing for a port which drops nothing", () => {
    withoutDrops("ports");
    const { world, id, task, gatherer } = setup(output, layout);

    gatherRunner.run(taskContext(world, gatherer, task));

    expect(world.entities.get(id, "ports").output).toBeUndefined();
    expect(world.entities.get(gatherer, "inventory")).toEqual({ items: {} });
  });
});
