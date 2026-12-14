import {
  getDataConfig,
  getRecipe,
  itemTypes,
  regionPosToId,
  tiles,
  tileToId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  type EntityId,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Inventory,
  type ItemType,
  type Pos,
  type StructureType,
  type Tile,
} from "@colony-builder/shared";
import {
  droppedItems,
  findRecipeId,
  taskContext,
} from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  gatherEntityTask,
  gatherStructureTask,
  gatherTileTask,
} from "./gather.ts";

const { drops, tasks } = getDataConfig();
const target: Pos = [5.5, 5.5];
const far: Pos = [0, 0];

// What is gathered from, and what each gives.
const [dropTile, tileDrop] =
  [...drops.tiles][0] ?? raise(new Error("No tile drops anything"));
const [entityType, entityDrop] =
  [...drops.entities][0] ?? raise(new Error("No entity drops anything"));
const structureType =
  [...drops.structures.keys()].find(
    (type): type is Exclude<StructureType, "conveyor"> => type !== "conveyor"
  ) ?? raise(new Error("No structure drops anything"));
const structureDrop =
  drops.structures.get(structureType) ??
  raise(new Error("A structure drops nothing"));

// Items which no drop gives.
const [
  itemA = raise(new Error("No item to spare")),
  itemB = raise(new Error("No second item to spare")),
] = itemTypes.filter(tpe => tpe !== entityDrop.type && tpe !== tileDrop.type);

afterEach(() => {
  vi.restoreAllMocks();
});

const countOf = (inventory: Inventory | undefined, item: ItemType) =>
  inventory?.items[item]?.count ?? 0;

/** How much of the item lies on the ground, however it is split up. */
const onGround = (world: World, item: ItemType) =>
  droppedItems(world).reduce((sum, held) => sum + countOf(held, item), 0);

const worldWithTile = (tile: Tile) => {
  const world = new World();
  world.terrain.add(
    regionPosToId(unsafeRegionPos([0, 0])),
    Array.from({ length: getDataConfig().world.regionSideLength ** 2 }, () =>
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

/** An entity at `at`, with an empty inventory unless `held` is given. */
const actorAt = (
  world: World,
  at: Pos,
  held: Inventory | undefined = { items: {} }
): EntityId => world.entities.spawn({ position: at, inventory: held });

describe("gatherTileTask", () => {
  const gatherTile = (point: Pos = target): GatherTile => ({
    type: "gatherTile",
    target: point,
    endsAt: undefined,
  });

  it.each<[Pos]>([[[5, 5]], [[5.5, 5.5]], [[5.9, 5.1]]])(
    "sends the entity to within reach of the middle, from %j",
    clicked => {
      const world = worldWithTile(dropTile);
      const id = actorAt(world, far);
      const task = gatherTile(clicked);

      const result = gatherTileTask(taskContext(world, id, task));

      expect(result.done).toBe(false);
      expectWithinReach(world.entities.get(id, "destination"), tileMiddle);
      // The task still says where was clicked.
      expect(task.target).toEqual(clicked);
    }
  );

  it("does not set a new destination while one is pending", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, far);
    const pending: Pos = [1, 1];
    world.entities.add(id, "destination", pending);

    gatherTileTask(taskContext(world, id, gatherTile()));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("starts the timer in reach without gathering early", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();

    const result = gatherTileTask(taskContext(world, id, task, 1));

    expect(result).toEqual({ done: false, changed: true });
    expect(task.endsAt).toBe(1 + tasks.duration);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("gathers once the duration has elapsed, and not before", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();
    gatherTileTask(taskContext(world, id, task, 0));

    const early = gatherTileTask(
      taskContext(world, id, task, tasks.duration / 2)
    );
    expect(early.done).toBe(false);
    expect(countOf(world.entities.get(id, "inventory"), tileDrop.type)).toBe(0);

    const result = gatherTileTask(taskContext(world, id, task, tasks.duration));

    expect(result.done).toBe(true);
    expect(
      countOf(world.entities.get(id, "inventory"), tileDrop.type)
    ).toBeGreaterThan(0);
  });

  it("drops what it gathers on the ground without an inventory", () => {
    const world = worldWithTile(dropTile);
    const id = world.entities.spawn({ position: tileMiddle });
    const task = gatherTile();
    gatherTileTask(taskContext(world, id, task, 0));

    gatherTileTask(taskContext(world, id, task, tasks.duration));

    const [dropped, ...others] = droppedItems(world);
    expect(others).toEqual([]);
    expect(countOf(dropped, tileDrop.type)).toBeGreaterThan(0);
    expect(world.entities.optGet(id, "inventory")).toBeUndefined();
  });

  it("restarts the timer when the entity leaves reach", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();
    gatherTileTask(taskContext(world, id, task, 1));

    world.entities.add(id, "position", far);
    const result = gatherTileTask(taskContext(world, id, task, 2));

    expect(result).toEqual({ done: false, changed: true });
    expect(task.endsAt).toBeUndefined();
  });

  it("gathers nothing from a tile that drops nothing", () => {
    const barren =
      tiles.find(tile => !drops.tiles.has(tile)) ??
      raise(new Error("Every tile drops something"));
    const world = worldWithTile(barren);
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();
    gatherTileTask(taskContext(world, id, task, 0));

    const result = gatherTileTask(taskContext(world, id, task, tasks.duration));

    expect(result.done).toBe(true);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });

  it("gathers nothing while the target terrain is unloaded", () => {
    const world = new World();
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();
    gatherTileTask(taskContext(world, id, task, 0));

    gatherTileTask(taskContext(world, id, task, tasks.duration));

    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });
});

describe("gatherStructureTask", () => {
  // A structure at `at`, and the task that gathers it.
  const withStructure = (at: Pos = [30, 40]) => {
    const world = new World();
    world.structures.addStructureAt(at, { type: structureType });
    const [regionId, subTileId] = worldPosToRegionIds(at);
    const task: GatherStructure = {
      type: "gatherStructure",
      regionId,
      subTileId,
      endsAt: undefined,
    };
    const structure = () =>
      world.structures.optGetStructure(regionId, subTileId);
    return { world, task, structure };
  };

  it.each<[Pos]>([[[30, 40]], [[30.5, 40.5]], [[30.9375, 40.0625]]])(
    "sends the entity to within reach of a structure at %j",
    at => {
      const { world, task, structure } = withStructure(at);
      const id = actorAt(world, far);

      gatherStructureTask(taskContext(world, id, task));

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

    gatherStructureTask(taskContext(world, id, task));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("starts the timer in reach without gathering early", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);

    const result = gatherStructureTask(taskContext(world, id, task, 1));

    expect(result.done).toBe(false);
    expect(task.endsAt).toBe(1 + tasks.duration);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    expect(structure()).toBeDefined();
  });

  it("gathers what it drops, removing the structure, once the duration has elapsed", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);
    gatherStructureTask(taskContext(world, id, task, 0));

    const result = gatherStructureTask(
      taskContext(world, id, task, tasks.duration)
    );

    expect(result.done).toBe(true);
    expect(
      countOf(world.entities.get(id, "inventory"), structureDrop.type)
    ).toBeGreaterThan(0);
    expect(structure()).toBeUndefined();
  });

  it("gathers nothing from a structure that drops nothing", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);
    vi.spyOn(drops.structures, "get").mockReturnValue(undefined);
    gatherStructureTask(taskContext(world, id, task, 0));

    gatherStructureTask(taskContext(world, id, task, tasks.duration));

    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });

  it("is done at once when the structure no longer exists", () => {
    const { task } = withStructure();
    const world = new World();
    const id = actorAt(world, far);

    const result = gatherStructureTask(taskContext(world, id, task));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });
});

describe("gatherEntityTask", () => {
  // A gatherer at `from`, and an entity of a gatherable type at the target.
  const pair = (from: Pos, gatherer?: Inventory) => {
    const world = new World();
    const gathererId =
      gatherer == null ? actorAt(world, from) : actorAt(world, from, gatherer);
    const gathered = world.entities.spawn({
      position: target,
      type: entityType,
    });
    const task: GatherEntity = {
      type: "gatherEntity",
      id: gathered,
      endsAt: undefined,
    };
    return { world, gatherer: gathererId, gathered, task };
  };

  it("sends the entity to within reach of the target's position", () => {
    const { world, gatherer, task } = pair(far);

    const result = gatherEntityTask(taskContext(world, gatherer, task));

    expect(result.done).toBe(false);
    expectWithinReach(world.entities.get(gatherer, "destination"), target);
  });

  it("keeps its destination while the target stays put", () => {
    const { world, gatherer, task } = pair(far);
    gatherEntityTask(taskContext(world, gatherer, task));
    const destination = world.entities.get(gatherer, "destination");

    gatherEntityTask(taskContext(world, gatherer, task));

    expect(world.entities.get(gatherer, "destination")).toBe(destination);
  });

  it("follows the target once it moves out of reach of the destination", () => {
    const { world, gatherer, gathered, task } = pair(far);
    gatherEntityTask(taskContext(world, gatherer, task));
    const moved: Pos = [20, 20];
    world.entities.add(gathered, "position", moved);

    gatherEntityTask(taskContext(world, gatherer, task));

    expect(
      vector.distTo(world.entities.get(gatherer, "destination"), moved)
    ).toBeLessThan(tasks.radius);
  });

  it("gathers the entity on the first tick in reach, removing it", () => {
    const { world, gatherer, gathered, task } = pair(target);

    const result = gatherEntityTask(taskContext(world, gatherer, task));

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

    const result = gatherEntityTask(taskContext(world, gatherer, task));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(gatherer, "destination")).toBeUndefined();
  });

  it("gathers nothing from a type which drops nothing", () => {
    const { world, gatherer, gathered, task } = pair(target);
    vi.spyOn(drops.entities, "get").mockReturnValue(undefined);

    gatherEntityTask(taskContext(world, gatherer, task));

    expect(world.entities.get(gatherer, "inventory")).toEqual({ items: {} });
    expect(world.entities.optGet(gathered, "position")).toBeUndefined();
  });

  it("gathers nothing from an entity of no type", () => {
    const { world, gatherer } = pair(target);
    const untyped = world.entities.spawn({ position: target });

    gatherEntityTask(
      taskContext(world, gatherer, {
        type: "gatherEntity",
        id: untyped,
        endsAt: undefined,
      })
    );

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

      gatherEntityTask(taskContext(world, gatherer, task));

      const inventory = world.entities.get(gatherer, "inventory");
      expect(countOf(inventory, itemA)).toBe(3);
      expect(countOf(inventory, itemB)).toBe(3);
    });

    it("leaves on the ground what the gatherer has no room for", () => {
      const { world, gatherer, task } = loaded({
        items: {},
        types: [entityDrop.type],
      });

      gatherEntityTask(taskContext(world, gatherer, task));

      const inventory = world.entities.get(gatherer, "inventory");
      expect(countOf(inventory, itemA) + countOf(inventory, itemB)).toBe(0);
      expect(onGround(world, itemA)).toBe(countA);
      expect(onGround(world, itemB)).toBe(countB);
    });

    it("drops it all on the ground for a gatherer with no inventory", () => {
      const { world, gatherer, task } = loaded();
      world.entities.delete(gatherer, "inventory");

      gatherEntityTask(taskContext(world, gatherer, task));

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
      type: "active",
      recipe,
      progress: 0.5,
    });

    gatherEntityTask(taskContext(world, gatherer, task));

    const inventory = world.entities.get(gatherer, "inventory");
    for (const { type, count } of getRecipe(recipe).inputs) {
      expect(countOf(inventory, type)).toBeGreaterThanOrEqual(count);
    }
  });
});
