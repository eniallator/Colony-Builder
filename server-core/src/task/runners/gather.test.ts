import {
  getDataConfig,
  getRecipe,
  itemTypes,
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  type EntityId,
  type Facing,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Inventory,
  type ItemType,
  type Pos,
  type StructureType,
  type Task,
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

import type { TaskValidatorCtx } from "../types.ts";
import {
  gatherEntityRunner,
  gatherStructureRunner,
  gatherTileRunner,
} from "./gather.ts";

const { drops, tasks } = getDataConfig();
const target: Pos = [5.5, 5.5];
const far: Pos = [0, 0];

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
    const task: GatherStructure = {
      type: "gatherStructure",
      regionId,
      subTileId,
    };

    const result = gatherStructureRunner.run(
      taskContext(world, gatherer, task, now)
    );

    expect(result).toEqual({ done: true });
    expect(
      world.structures.optGetStructure(regionId, subTileId)
    ).not.toBeNull();
  });
});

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

// How much of the item lies on the ground, however it is split up.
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

describe("gatherTileRunner.validate", () => {
  const task: GatherTile = {
    type: "gatherTile",
    target,
    endsAt: undefined,
  };
  const withTile = (tile: Tile | undefined) => {
    const world = new World();
    vi.spyOn(world.terrain, "optTileAt").mockReturnValue(tile);
    return world;
  };

  it("is allowed for a tile that drops something", () => {
    expect(gatherTileRunner.validate(asked(withTile(dropTile), task))).toBe(
      true
    );
  });

  it("is refused for a tile that drops nothing", () => {
    const barren =
      tiles.find(tile => !drops.tiles.has(tile)) ??
      raise(new Error("Every tile drops something"));

    expect(gatherTileRunner.validate(asked(withTile(barren), task))).toBe(
      false
    );
  });

  it("is refused for terrain which isn't loaded", () => {
    expect(gatherTileRunner.validate(asked(withTile(undefined), task))).toBe(
      false
    );
  });
});

describe("gatherStructureRunner.validate", () => {
  const [regionId, subTileId] = worldPosToRegionIds(target);
  const task: GatherStructure = {
    type: "gatherStructure",
    regionId,
    subTileId,
    endsAt: undefined,
  };
  const withStructure = () => {
    const world = new World();
    world.structures.addStructureAt(target, { type: structureType });
    return world;
  };

  it("is refused where there is no structure", () => {
    expect(gatherStructureRunner.validate(asked(new World(), task))).toBe(
      false
    );
  });

  it("is allowed for a structure that drops something", () => {
    expect(gatherStructureRunner.validate(asked(withStructure(), task))).toBe(
      true
    );
  });

  it("is refused for a structure that drops nothing", () => {
    const world = withStructure();
    vi.spyOn(drops.structures, "has").mockReturnValue(false);

    expect(gatherStructureRunner.validate(asked(world, task))).toBe(false);
  });
});

describe("gatherEntityRunner.validate", () => {
  const gathering = (id: EntityId): GatherEntity => ({
    type: "gatherEntity",
    id,
    endsAt: undefined,
  });
  const withTarget = () => {
    const world = new World();
    const id = world.entities.spawn({ position: target, type: entityType });
    return { world, id };
  };

  it("is allowed for an entity of a type that drops something", () => {
    const { world, id } = withTarget();

    expect(gatherEntityRunner.validate(asked(world, gathering(id)))).toBe(true);
  });

  it("is refused for a type that drops nothing", () => {
    const { world, id } = withTarget();
    vi.spyOn(drops.entities, "has").mockReturnValue(false);

    expect(gatherEntityRunner.validate(asked(world, gathering(id)))).toBe(
      false
    );
  });

  it("is refused for an entity which has gone", () => {
    expect(
      gatherEntityRunner.validate(asked(new World(), gathering(nobody)))
    ).toBe(false);
  });

  it("is refused for gathering itself", () => {
    const { world, id } = withTarget();

    expect(gatherEntityRunner.validate(asked(world, gathering(id), id))).toBe(
      false
    );
  });
});

describe("gatherTileRunner.run", () => {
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

      const result = gatherTileRunner.run(taskContext(world, id, task));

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

    gatherTileRunner.run(taskContext(world, id, gatherTile()));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("starts the timer in reach without gathering early", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();

    const result = gatherTileRunner.run(taskContext(world, id, task, 1));

    expect(result).toEqual({ done: false, changed: true });
    expect(task.endsAt).toBe(1 + tasks.duration);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("gathers once the duration has elapsed, and not before", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();
    gatherTileRunner.run(taskContext(world, id, task, 0));

    const early = gatherTileRunner.run(
      taskContext(world, id, task, tasks.duration / 2)
    );
    expect(early.done).toBe(false);
    expect(countOf(world.entities.get(id, "inventory"), tileDrop.type)).toBe(0);

    const result = gatherTileRunner.run(
      taskContext(world, id, task, tasks.duration)
    );

    expect(result.done).toBe(true);
    expect(
      countOf(world.entities.get(id, "inventory"), tileDrop.type)
    ).toBeGreaterThan(0);
  });

  it("drops what it gathers on the ground without an inventory", () => {
    const world = worldWithTile(dropTile);
    const id = world.entities.spawn({ position: tileMiddle });
    const task = gatherTile();
    gatherTileRunner.run(taskContext(world, id, task, 0));

    gatherTileRunner.run(taskContext(world, id, task, tasks.duration));

    const [dropped, ...others] = droppedItems(world);
    expect(others).toEqual([]);
    expect(countOf(dropped, tileDrop.type)).toBeGreaterThan(0);
    expect(world.entities.optGet(id, "inventory")).toBeUndefined();
  });

  it("restarts the timer when the entity leaves reach", () => {
    const world = worldWithTile(dropTile);
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();
    gatherTileRunner.run(taskContext(world, id, task, 1));

    world.entities.add(id, "position", far);
    const result = gatherTileRunner.run(taskContext(world, id, task, 2));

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
    gatherTileRunner.run(taskContext(world, id, task, 0));

    const result = gatherTileRunner.run(
      taskContext(world, id, task, tasks.duration)
    );

    expect(result.done).toBe(true);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });

  it("gathers nothing while the target terrain is unloaded", () => {
    const world = new World();
    const id = actorAt(world, tileMiddle);
    const task = gatherTile();
    gatherTileRunner.run(taskContext(world, id, task, 0));

    gatherTileRunner.run(taskContext(world, id, task, tasks.duration));

    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });
});

describe("gatherStructureRunner.run", () => {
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

      gatherStructureRunner.run(taskContext(world, id, task));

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

    gatherStructureRunner.run(taskContext(world, id, task));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("starts the timer in reach without gathering early", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);

    const result = gatherStructureRunner.run(taskContext(world, id, task, 1));

    expect(result.done).toBe(false);
    expect(task.endsAt).toBe(1 + tasks.duration);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    expect(structure()).toBeDefined();
  });

  it("gathers what it drops, removing the structure, once the duration has elapsed", () => {
    const { world, task, structure } = withStructure();
    const id = actorAt(world, structure()?.worldPos ?? far);
    gatherStructureRunner.run(taskContext(world, id, task, 0));

    const result = gatherStructureRunner.run(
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
    gatherStructureRunner.run(taskContext(world, id, task, 0));

    gatherStructureRunner.run(taskContext(world, id, task, tasks.duration));

    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
  });

  it("is done at once when the structure no longer exists", () => {
    const { task } = withStructure();
    const world = new World();
    const id = actorAt(world, far);

    const result = gatherStructureRunner.run(taskContext(world, id, task));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });
});

describe("gatherStructureRunner.run, on belts", () => {
  const { subTileSideLength } = getDataConfig().world;
  const beltDrop =
    drops.structures.get("conveyor") ??
    raise(new Error("A belt drops nothing"));
  // What each tile of a belt gives.
  const perTile =
    beltDrop.count.type === "constant"
      ? beltDrop.count.value
      : raise(new Error("A belt gives a different count each time"));

  // A belt of `tiles` tiles, centred at `at`.
  const lay = (world: World, at: Pos, facing: Facing, tiles = 1) => {
    world.structures.addStructureAt(at, {
      type: "conveyor",
      data: { facing, length: tiles * subTileSideLength },
    });
  };
  const isLaid = (world: World, at: Pos) =>
    world.structures.structureAt(at, "conveyor") != null;

  // Has an entity beside the belt at `at` gather it, with the time it takes.
  const gatherAt = (world: World, at: Pos) => {
    const [regionId, subTileId] = worldPosToRegionIds(at);
    const task: GatherStructure = {
      type: "gatherStructure",
      regionId,
      subTileId,
      endsAt: undefined,
    };
    const id = actorAt(world, at);
    const result = gatherStructureRunner.run(taskContext(world, id, task, 1));
    return { id, result };
  };

  it("takes a belt apart at once", () => {
    const world = new World();
    lay(world, [30.5, 40.5], "right");

    const { id, result } = gatherAt(world, [30.5, 40.5]);

    expect(result.done).toBe(true);
    expect(isLaid(world, [30.5, 40.5])).toBe(false);
    expect(countOf(world.entities.get(id, "inventory"), beltDrop.type)).toBe(
      perTile
    );
  });

  it("takes the belts joined to it in its line, whichever way they face", () => {
    const world = new World();
    lay(world, [30.5, 40.5], "right");
    lay(world, [31.5, 40.5], "left");
    lay(world, [32.5, 40.5], "right");

    const { id } = gatherAt(world, [31.5, 40.5]);

    for (const x of [30.5, 31.5, 32.5]) {
      expect(isLaid(world, [x, 40.5])).toBe(false);
    }
    expect(countOf(world.entities.get(id, "inventory"), beltDrop.type)).toBe(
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
    expect(countOf(world.entities.get(id, "inventory"), beltDrop.type)).toBe(
      3 * perTile
    );
  });

  it("gives for every tile of the longer belts", () => {
    const world = new World();
    lay(world, [29.5, 40.5], "right");
    lay(world, [31.5, 40.5], "right", 3);
    lay(world, [33.5, 40.5], "right");

    const { id } = gatherAt(world, [31.5, 40.5]);

    expect(isLaid(world, [29.5, 40.5])).toBe(false);
    expect(isLaid(world, [33.5, 40.5])).toBe(false);
    expect(countOf(world.entities.get(id, "inventory"), beltDrop.type)).toBe(
      5 * perTile
    );
  });

  it("leaves the belts past a gap", () => {
    const world = new World();
    lay(world, [30.5, 40.5], "right");
    lay(world, [31.5, 40.5], "right");
    lay(world, [33.5, 40.5], "right");

    const { id } = gatherAt(world, [30.5, 40.5]);

    expect(isLaid(world, [31.5, 40.5])).toBe(false);
    expect(isLaid(world, [33.5, 40.5])).toBe(true);
    expect(countOf(world.entities.get(id, "inventory"), beltDrop.type)).toBe(
      2 * perTile
    );
  });

  it("leaves the belts which turn off its line", () => {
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

describe("gatherEntityRunner.run", () => {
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

    const result = gatherEntityRunner.run(taskContext(world, gatherer, task));

    expect(result.done).toBe(false);
    expectWithinReach(world.entities.get(gatherer, "destination"), target);
  });

  it("keeps its destination while the target stays put", () => {
    const { world, gatherer, task } = pair(far);
    gatherEntityRunner.run(taskContext(world, gatherer, task));
    const destination = world.entities.get(gatherer, "destination");

    gatherEntityRunner.run(taskContext(world, gatherer, task));

    expect(world.entities.get(gatherer, "destination")).toBe(destination);
  });

  it("follows the target once it moves out of reach of the destination", () => {
    const { world, gatherer, gathered, task } = pair(far);
    gatherEntityRunner.run(taskContext(world, gatherer, task));
    const moved: Pos = [20, 20];
    world.entities.add(gathered, "position", moved);

    gatherEntityRunner.run(taskContext(world, gatherer, task));

    expect(
      vector.distTo(world.entities.get(gatherer, "destination"), moved)
    ).toBeLessThan(tasks.radius);
  });

  it("gathers the entity on the first tick in reach, removing it", () => {
    const { world, gatherer, gathered, task } = pair(target);

    const result = gatherEntityRunner.run(taskContext(world, gatherer, task));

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

    const result = gatherEntityRunner.run(taskContext(world, gatherer, task));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(gatherer, "destination")).toBeUndefined();
  });

  it("gathers nothing from a type which drops nothing", () => {
    const { world, gatherer, gathered, task } = pair(target);
    vi.spyOn(drops.entities, "get").mockReturnValue(undefined);

    gatherEntityRunner.run(taskContext(world, gatherer, task));

    expect(world.entities.get(gatherer, "inventory")).toEqual({ items: {} });
    expect(world.entities.optGet(gathered, "position")).toBeUndefined();
  });

  it("gathers nothing from an entity of no type", () => {
    const { world, gatherer } = pair(target);
    const untyped = world.entities.spawn({ position: target });

    gatherEntityRunner.run(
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

      gatherEntityRunner.run(taskContext(world, gatherer, task));

      const inventory = world.entities.get(gatherer, "inventory");
      expect(countOf(inventory, itemA)).toBe(3);
      expect(countOf(inventory, itemB)).toBe(3);
    });

    it("leaves on the ground what the gatherer has no room for", () => {
      const { world, gatherer, task } = loaded({
        items: {},
        types: [entityDrop.type],
      });

      gatherEntityRunner.run(taskContext(world, gatherer, task));

      const inventory = world.entities.get(gatherer, "inventory");
      expect(countOf(inventory, itemA) + countOf(inventory, itemB)).toBe(0);
      expect(onGround(world, itemA)).toBe(countA);
      expect(onGround(world, itemB)).toBe(countB);
    });

    it("drops it all on the ground for a gatherer with no inventory", () => {
      const { world, gatherer, task } = loaded();
      world.entities.delete(gatherer, "inventory");

      gatherEntityRunner.run(taskContext(world, gatherer, task));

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

    gatherEntityRunner.run(taskContext(world, gatherer, task));

    const inventory = world.entities.get(gatherer, "inventory");
    for (const { type, count } of getRecipe(recipe).inputs) {
      expect(countOf(inventory, type)).toBeGreaterThanOrEqual(count);
    }
  });
});
