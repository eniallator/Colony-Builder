import {
  addItemToInventory,
  addTasks,
  allEntityTypes,
  createPile,
  createPlayer,
  createRobot,
  createSite,
  defaultDataConfig,
  FACINGS,
  getRecipe,
  IDLE_PROCESS,
  itemTypes,
  progressOf,
  regionIdsToWorldPos,
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  type DismantlingProcess,
  type EntityId,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Inventory,
  type ItemType,
  type PlaceItem,
  type ProcessAction,
  type StructureData,
  type StructureType,
  type Task,
  type Tile,
  type Time,
  type WorkProcess,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { Vector } from "vectyped/classes";
import { afterEach, describe, expect, it, vi } from "vitest";

import { handleTaskAction } from "./actionHandler.ts";
import { isValidTask, taskSystem as serverTaskSystem } from "./system.ts";

// Only ever moves forwards, and tasks are relative to it, so tests share it.
const time: Time = { start: 0, lastFrame: 0, now: 0, delta: 0 };

const stateOf = (world: World) => ({
  world,
  time,
  players: new Map(),
  lastPositions: new Map(),
});

// The task system only needs the world and the clock, so tests supply the world.
// Like the game, it moves the clock on by `dt` before running.
const taskSystem = ({ world, dt }: { world: World; dt: number }) => {
  time.lastFrame = time.now;
  time.now += dt;
  time.delta = dt;
  serverTaskSystem(stateOf(world));
};

// A gather task starts its timer on the first tick in reach, then finishes
// once the duration has elapsed.
const runGather = (world: World) => {
  taskSystem({ world, dt: 0 });
  taskSystem({ world, dt: defaultDataConfig.tasks.duration });
};

const target = Vector.create(5.5, 5.5);

/** The tiles which can be gathered from, and what each drops. */
const tileYields = [
  ["iron_deposit", "iron_ore"],
  ["copper_deposit", "copper_ore"],
  ["stone", "rock"],
] as const;

const barrenTile =
  tiles.find(tile => tileYields.every(([yielding]) => yielding !== tile)) ??
  raise(new Error("Every tile drops something"));

// Checks that only `item` was gathered. How many is random, but never none.
const expectOnlyGathered = (inventory: Inventory, item: ItemType) => {
  expect(Object.keys(inventory.items)).toEqual([item]);
  expect(inventory.items[item]?.count).toBeGreaterThan(0);
};

const worldWithTile = (tile: Tile) => {
  const world = new World();
  world.terrain.add(
    regionPosToId(unsafeRegionPos([0, 0])),
    Array.from({ length: defaultDataConfig.world.regionSideLength ** 2 }, () =>
      tileToId(tile)
    )
  );
  return world;
};

const stopRepeating = (world: World, id: EntityId): void => {
  world.entities.add(id, "taskList", {
    ...world.entities.get(id, "taskList"),
    mode: "once",
  });
};

const tasksOf = (world: World, id: EntityId) => [
  ...world.entities.get(id, "taskList").tasks.values(),
];

/** Adds the task to the end of the entity's list. */
const queue = (world: World, id: EntityId, task: Task): void => {
  addTasks(world.entities.get(id, "taskList"), [task]);
};

const gather = (endsAt?: number): GatherTile => ({
  type: "gatherTile",
  target: target.copy(),
  endsAt,
});

// Ordered on a tile, as the client does it.
const drop: Task = { type: "dropInventory", target: target.copy().floor() };

// as-never-needed: it has to be outside `Task`, so no typed value or `satisfies` fits.
const unknownTask = { type: "unknown" } as never;

/** What each item lying on the ground holds. */
const droppedIn = (world: World) =>
  world.entities
    .query("canPickup")
    .map(id => world.entities.get(id, "inventory"));

const gatherOf = (id: EntityId): GatherEntity => ({
  type: "gatherEntity",
  id,
  endsAt: undefined,
});

// The one structure that drops nothing.
const belt: StructureData = {
  type: "conveyor",
  data: { facing: FACINGS[0], length: 1 },
};

// Tasks act on the centre of their target tile.
const centre = () => target.copy().floor().add(0.5);
const nearTarget = centre;

const { placeables } = defaultDataConfig.placing;

// One which goes anywhere, and takes just one of the item.
const placeableType =
  itemTypes.find(tpe => {
    const placeable = placeables.get(tpe);
    return placeable?.cost === 1 && placeable.rules.length === 0;
  }) ?? raise(new Error("Nothing can be placed anywhere for one item"));

/** The item which goes down as a pile. */
const pileItem =
  itemTypes.find(tpe => placeables.get(tpe)?.type === "pile") ??
  raise(new Error("Nothing places a pile"));

/** How much of the item a pile takes to place. */
const pileCost =
  placeables.get(pileItem)?.cost ?? raise(new Error("A pile has no cost"));

/** How much a pile gives when it is gathered. */
const pileGathered = (() => {
  const { count } =
    defaultDataConfig.drops.entities.get("pile") ??
    raise(new Error("A pile gives nothing"));
  return count.type === "constant"
    ? count.value
    : raise(new Error("A pile gives a varying amount"));
})();

// Placing acts on the target itself, which is out of reach of the origin.
const placing = (itemType: ItemType = placeableType): PlaceItem => ({
  type: "placeItem",
  itemType,
  target: target.copy(),
});

/** Has every spot refuse the placeable, until the returned function is run. */
const refuseEverywhere = () => {
  const rules = placeables.get(placeableType)?.rules;
  rules?.push({ type: "allowedTiles", tiles: new Set() });
  return () => rules?.pop();
};

/** A player at the target, holding `count` of an item. */
const holderOf = (world: World, count: number) => {
  const id = createPlayer(world, centre());
  world.entities.add(id, "inventory", { items: { [pileItem]: { count } } });
  return id;
};

describe("dropping on the spot", () => {
  const quickDrop: Task = {
    type: "dropInventory",
    items: [{ type: pileItem, count: 1 }],
  };

  it("puts just the items named at the entity's feet, straight away", () => {
    const world = new World();
    const id = holderOf(world, 2);
    queue(world, id, quickDrop);

    taskSystem({ world, dt: 0 });

    expect(world.entities.get(id, "inventory")).toEqual({
      items: { [pileItem]: { count: 1 } },
    });
    expect(droppedIn(world)).toEqual([{ items: { [pileItem]: { count: 1 } } }]);
    const [item = id] = world.entities.query("canPickup");
    expect(world.entities.get(item, "position").distTo(centre())).toBeLessThan(
      Math.sqrt(defaultDataConfig.items.pickupSqrRadius)
    );
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("is not repeated by a looping list", () => {
    const world = new World();
    const id = holderOf(world, 2);
    queue(world, id, quickDrop);

    taskSystem({ world, dt: 0 });

    expect(tasksOf(world, id)).toEqual([]);
  });
});

describe("dropping on a tile", () => {
  it("scatters around the middle of the tile", () => {
    // No scatter at all from the middle of the range.
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const world = new World();
    const id = holderOf(world, 1);
    queue(world, id, drop);

    taskSystem({ world, dt: 0 });

    const [item = id] = world.entities.query("canPickup");
    expect(world.entities.get(item, "position")).toEqual(centre());
    vi.restoreAllMocks();
  });
});

describe("working a site", () => {
  const { duration } =
    defaultDataConfig.processing.construction.get("carpenter") ??
    raise(new Error("A carpenter can't be built"));

  it("can't be asked for while the site needs materials", () => {
    const world = new World();
    const site = createSite(world, centre(), {
      type: "carpenter",
      facing: "right",
    });
    const worker = createPlayer(world, centre());

    expect(
      isValidTask(world, worker, { type: "workProcess", processor: site })
    ).toBe(false);
  });

  it("takes what it is built from, then adds to it over its own time", () => {
    const world = new World();
    const site = createSite(world, centre(), {
      type: "carpenter",
      facing: "right",
    });
    const process = world.entities.get(site, "process");
    const inventory = world.entities.get(site, "inventory");
    if (process.type === "queued") {
      for (const { type: tpe, count } of getRecipe(process.recipe).inputs) {
        inventory.items[tpe] = { count };
      }
    }
    const worker = createPlayer(world, centre());
    queue(world, worker, { type: "workProcess", processor: site });

    taskSystem({ world, dt: 0 });
    taskSystem({ world, dt: duration / 4 });

    // All it needs is in the work, so it takes no more.
    expect(world.entities.get(site, "inventory")).toEqual({
      items: {},
      types: [],
    });
    const working = world.entities.get(site, "process");
    expect(working.type).toBe("active");
    expect(progressOf(working, time.now)).toBeCloseTo(0.25);
  });
});

describe("dismantling", () => {
  const { dismantleDuration } = defaultDataConfig.tasks;
  const { recipe: buildRecipe } =
    defaultDataConfig.processing.construction.get("carpenter") ??
    raise(new Error("A carpenter can't be built"));
  const makeRecipe = findRecipeId(
    id =>
      defaultDataConfig.processing.processors
        .get("carpenter")
        ?.recipes.has(id) === true
  );
  const mallet =
    itemTypes.find(tpe => placeables.get(tpe)?.type === "carpenter") ??
    raise(new Error("Nothing places a carpenter"));
  const founder = placeables.get(mallet) ?? raise(new Error("No placeable"));
  // Something a carpenter holds which nothing here accounts for otherwise.
  const keepsake =
    itemTypes.find(
      tpe =>
        tpe !== mallet &&
        [buildRecipe, makeRecipe].every(id =>
          getRecipe(id).inputs.every(input => input.type !== tpe)
        )
    ) ?? raise(new Error("Every item is accounted for"));

  /** A carpenter being taken apart, which was doing `previous`. */
  const dismantling = (
    previous: DismantlingProcess["previous"] = { type: "idle" },
    progress = 0
  ) => {
    const world = new World();
    const id = world.entities.spawn({
      type: "carpenter",
      position: centre(),
      bounds: defaultDataConfig.entities.bounds.carpenter,
      inventory: { items: { [keepsake]: { count: 2 } } },
      process: { type: "dismantling", progress, previous },
    });
    return { world, id };
  };

  const addWorker = (world: World, id: EntityId, inventory?: Inventory) => {
    const worker = createPlayer(world, centre());
    world.entities.add(worker, "inventory", inventory ?? { items: {} });
    queue(world, worker, { type: "workProcess", processor: id });
    return worker;
  };

  const progressNow = (world: World, id: EntityId) => {
    const process = world.entities.get(id, "process");
    return process.type === "dismantling"
      ? progressOf(process, time.now)
      : raise(new Error("Not being dismantled"));
  };

  // The worker joins the work first, and then it is done once its time is up.
  const dismantle = (world: World) => {
    taskSystem({ world, dt: 0 });
    taskSystem({ world, dt: dismantleDuration });
  };

  /** What putting each of `groups` of items into one inventory comes to. */
  const totalOf = (...groups: { type: ItemType; count: number }[][]) => {
    const total: Inventory = { items: {} };
    for (const item of groups.flat()) addItemToInventory(total, item);
    return total;
  };

  const malletItem = { type: mallet, count: founder.cost };
  const keepsakes = { type: keepsake, count: 2 };

  it("adds its share of the work each tick, which the others share too", () => {
    const { world, id } = dismantling();
    addWorker(world, id);

    taskSystem({ world, dt: 0 });
    taskSystem({ world, dt: dismantleDuration / 4 });
    expect(progressNow(world, id)).toBeCloseTo(0.25);

    addWorker(world, id);
    taskSystem({ world, dt: 0 });
    taskSystem({ world, dt: dismantleDuration / 4 });
    // The second adds half of what the first does.
    expect(progressNow(world, id)).toBeCloseTo(0.25 + 0.25 * 1.5);
  });

  it("gives whoever finishes what it held, what it was built from and what founded it", () => {
    const { world, id } = dismantling();
    const worker = addWorker(world, id);

    dismantle(world);

    expect(world.entities.get(worker, "inventory")).toEqual(
      totalOf([keepsakes], getRecipe(buildRecipe).inputs, [malletItem])
    );
    expect(world.entities.optGet(id, "position")).toBeUndefined();
    expect(tasksOf(world, worker)).toEqual([]);
  });

  it("gives back the materials of a recipe under way", () => {
    const { world, id } = dismantling({
      type: "active",
      recipe: makeRecipe,
      progress: 0.5,
    });
    const worker = addWorker(world, id);

    dismantle(world);

    expect(world.entities.get(worker, "inventory")).toEqual(
      totalOf(
        [keepsakes],
        getRecipe(makeRecipe).inputs,
        getRecipe(buildRecipe).inputs,
        [malletItem]
      )
    );
  });

  it("gives back a site's materials just once, from the work which used them", () => {
    const world = new World();
    const id = createSite(world, centre(), {
      type: "carpenter",
      facing: "right",
    });
    world.entities.add(id, "inventory", { items: {}, types: [] });
    world.entities.add(id, "process", {
      type: "dismantling",
      progress: 0,
      previous: { type: "active", recipe: buildRecipe, progress: 0.5 },
    });
    const worker = addWorker(world, id);

    dismantle(world);

    expect(world.entities.get(worker, "inventory")).toEqual(
      totalOf(getRecipe(buildRecipe).inputs, [malletItem])
    );
  });

  it("leaves what there is no room for on the ground", () => {
    const { world, id } = dismantling();
    const worker = addWorker(world, id, { items: {}, types: [] });

    dismantle(world);

    expect(world.entities.get(worker, "inventory").items).toEqual({});
    expect(droppedIn(world)).toEqual(
      expect.arrayContaining([{ items: { [mallet]: { count: founder.cost } } }])
    );
  });

  describe("with nothing which founds it", () => {
    afterEach(() => {
      placeables.set(mallet, founder);
    });

    it("gives back no more than the rest", () => {
      placeables.delete(mallet);
      const { world, id } = dismantling();
      const worker = addWorker(world, id);

      dismantle(world);

      expect(world.entities.get(worker, "inventory")).toEqual(
        totalOf([keepsakes], getRecipe(buildRecipe).inputs)
      );
    });
  });
});

describe("workProcess with an action", () => {
  // An idle carpenter, and a player at `from` set to do `action` to it.
  const setup = (action: ProcessAction, from = centre()) => {
    const world = new World();
    const processor = world.entities.spawn({
      type: "carpenter",
      position: centre(),
      bounds: defaultDataConfig.entities.bounds.carpenter,
      inventory: { items: {} },
      process: IDLE_PROCESS,
    });
    const worker = createPlayer(world, from);
    queue(world, worker, { type: "workProcess", processor, action });
    stopRepeating(world, worker);
    return { world, processor, worker };
  };

  it("changes the process once the worker is there, then works it", () => {
    const { world, processor, worker } = setup({ type: "dismantle" });
    expect(world.entities.get(processor, "process")).toEqual(IDLE_PROCESS);

    taskSystem({ world, dt: 0 });

    expect(world.entities.get(processor, "process")).toMatchObject({
      type: "dismantling",
      pace: { workers: new Set([worker]) },
    });
    expect(tasksOf(world, worker)).toEqual([
      { type: "workProcess", processor },
    ]);
  });

  it("leaves the process as it is while the worker is on its way", () => {
    const far = centre().add([defaultDataConfig.placing.radius + 1, 0]);
    const { world, processor } = setup({ type: "dismantle" }, far);

    taskSystem({ world, dt: 0 });

    expect(world.entities.get(processor, "process")).toEqual(IDLE_PROCESS);
  });

  it("is done once the worker has made the change, if nothing is left to work", () => {
    const { world, processor, worker } = setup({ type: "end" });

    taskSystem({ world, dt: 0 });

    expect(world.entities.get(processor, "process")).toEqual(IDLE_PROCESS);
    expect(tasksOf(world, worker)).toEqual([]);
  });

  it("is done if the processor has gone", () => {
    const { world, processor, worker } = setup({ type: "end" });
    world.entities.despawn(processor);

    taskSystem({ world, dt: 0 });

    expect(tasksOf(world, worker)).toEqual([]);
  });

  it("is valid for a processor which can't be worked until the change", () => {
    const { world, worker } = setup({ type: "dismantle" });
    const site = createSite(world, centre(), {
      type: "carpenter",
      facing: "right",
    });

    expect(
      isValidTask(world, worker, { type: "workProcess", processor: site })
    ).toBe(false);
    expect(
      isValidTask(world, worker, {
        type: "workProcess",
        processor: site,
        action: { type: "dismantle" },
      })
    ).toBe(true);
  });
});

describe("placing a building", () => {
  it("turns its site the way asked, or to the right", () => {
    const world = worldWithTile("iron_deposit");
    const mallet =
      itemTypes.find(tpe => placeables.get(tpe)?.type === "carpenter") ??
      raise(new Error("Nothing places a carpenter"));
    const facings = () =>
      world.entities
        .query("result")
        .map(id => world.entities.get(id, "result").facing);

    for (const facing of ["up", undefined] as const) {
      const id = createPlayer(world, target.copy());
      world.entities.add(id, "inventory", {
        items: { [mallet]: { count: 1 } },
      });
      queue(world, id, {
        type: "placeItem",
        itemType: mallet,
        target: target.copy().add([facing == null ? 3 : 0, 0]),
        facing,
      });
      taskSystem({ world, dt: 1 });
    }

    expect(facings()).toEqual(expect.arrayContaining(["up", "right"]));
  });
});

describe("transferInventory", () => {
  // A player holding two of an item, beside a pile holding one of it.
  const beside = (direction: "give" | "take", from = centre()) => {
    const world = new World();
    const id = holderOf(world, 2);
    world.entities.add(id, "position", from);
    const targetId = createPile(world, centre());
    world.entities.add(targetId, "inventory", {
      items: { [pileItem]: { count: 1 } },
    });
    const task: Task = { type: "transferInventory", targetId, direction };
    queue(world, id, task);
    stopRepeating(world, id);
    const held = (of: EntityId) =>
      world.entities.get(of, "inventory").items[pileItem]?.count ?? 0;
    return { world, id, targetId, task, held };
  };

  it.each([
    ["give", 0, 3],
    ["take", 3, 0],
  ] as const)("moves everything on a %s", (direction, mine, theirs) => {
    const { world, id, targetId, held } = beside(direction);
    world.entities.flushDirtyEntities();

    taskSystem({ world, dt: 0 });

    expect(held(id)).toBe(mine);
    expect(held(targetId)).toBe(theirs);
    expect(tasksOf(world, id)).toEqual([]);
    expect(world.entities.flushDirtyEntities()).toEqual(
      expect.arrayContaining([id, targetId])
    );
  });

  it("moves only the items named, up to the count of each", () => {
    const { world, id, targetId, held } = beside("give");
    world.entities.get(id, "taskList").tasks.clear();
    queue(world, id, {
      type: "transferInventory",
      targetId,
      direction: "give",
      items: [{ type: pileItem, count: 1 }],
    });

    taskSystem({ world, dt: 0 });

    expect(held(id)).toBe(1);
    expect(held(targetId)).toBe(2);
  });

  it("walks to within the placing radius first", () => {
    const far = centre().add([defaultDataConfig.placing.radius + 1, 0]);
    const { world, id, task, held } = beside("give", far);

    taskSystem({ world, dt: 0 });

    const destination = world.entities.get(id, "destination");
    expect(destination.distTo(centre())).toBeLessThan(
      defaultDataConfig.placing.radius
    );
    expect(held(id)).toBe(2);
    expect(tasksOf(world, id)).toEqual([task]);
  });

  it("is dropped once the target has gone", () => {
    const { world, id, targetId, task, held } = beside("give");
    world.entities.despawn(targetId);

    expect(isValidTask(world, id, task)).toBe(false);
    taskSystem({ world, dt: 0 });

    expect(held(id)).toBe(2);
    expect(tasksOf(world, id)).toEqual([]);
  });
});

describe("taskSystem", () => {
  it("works on none of the tasks of a resting list", () => {
    const world = worldWithTile("iron_deposit");
    const id = createRobot(world, Vector.zero(2), [gather(), drop]);
    world.entities.add(id, "taskList", {
      ...world.entities.get(id, "taskList"),
      mode: "rest",
    });

    runGather(world);

    expect(tasksOf(world, id)).toEqual([gather(), drop]);
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  describe("gatherTile", () => {
    // Points across the tile `target` is on.
    it.each([
      [5, 5],
      [5.5, 5.5],
      [5.9, 5.1],
    ])(
      "sends the entity to within reach of the tile's middle, clicked at %s, %s",
      (x, y) => {
        const world = worldWithTile("iron_deposit");
        const task = { ...gather(), target: Vector.create(x, y) };
        const id = createRobot(world, Vector.zero(2), [task]);

        taskSystem({ world, dt: 1 });

        const destination = world.entities.get(id, "destination");
        expect(destination.distTo(centre())).toBeCloseTo(
          defaultDataConfig.tasks.radius,
          2
        );
        expect(destination.distTo(centre())).toBeLessThan(
          defaultDataConfig.tasks.radius
        );
        // The task still says where was clicked.
        expect(task.target.toArray()).toEqual([x, y]);
      }
    );

    it("starts gathering once it arrives at the destination it was sent to", () => {
      const world = worldWithTile("iron_deposit");
      const task = gather();
      const id = createRobot(world, Vector.zero(2), [task]);

      taskSystem({ world, dt: 1 });
      world.entities.add(id, "position", world.entities.get(id, "destination"));
      world.entities.delete(id, "destination");
      taskSystem({ world, dt: 1 });

      expect(task.endsAt).toBe(time.now + defaultDataConfig.tasks.duration);
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });

    it("does not set a new destination while one is pending", () => {
      const world = worldWithTile("iron_deposit");
      const id = createRobot(world, Vector.zero(2), [gather()]);
      const pending = Vector.create(1, 1);
      world.entities.add(id, "destination", pending);

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(id, "destination")).toBe(pending);
    });

    it("starts the timer in reach without gathering early", () => {
      const world = worldWithTile("iron_deposit");
      const task = gather();
      const id = createRobot(world, nearTarget(), [task]);

      taskSystem({ world, dt: 1 });

      expect(task.endsAt).toBe(time.now + defaultDataConfig.tasks.duration);
      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });

    it("does not gather before the timer has run out", () => {
      const world = worldWithTile("iron_deposit");
      const id = createRobot(world, nearTarget(), [gather()]);

      taskSystem({ world, dt: 0 });
      taskSystem({ world, dt: defaultDataConfig.tasks.duration / 2 });

      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    });

    it.each(tileYields)(
      "gathers from %s once the duration has elapsed",
      (tile, item) => {
        const world = worldWithTile(tile);
        const id = createRobot(world, nearTarget(), [gather()]);

        runGather(world);

        expectOnlyGathered(world.entities.get(id, "inventory"), item);
      }
    );

    it("drops what it gathers on the ground without an inventory", () => {
      const world = worldWithTile("iron_deposit");
      const id = createRobot(world, nearTarget(), [gather()]);
      world.entities.delete(id, "inventory");

      runGather(world);

      const [dropped = { items: {} }, ...others] = droppedIn(world);
      expect(others).toEqual([]);
      expectOnlyGathered(dropped, "iron_ore");
      expect(world.entities.optGet(id, "inventory")).toBeUndefined();
    });

    it("restarts the timer when the entity leaves reach", () => {
      const world = worldWithTile("iron_deposit");
      const task = gather();
      const id = createRobot(world, nearTarget(), [task]);
      taskSystem({ world, dt: 1 });

      world.entities.add(id, "position", Vector.zero(2));
      taskSystem({ world, dt: 1 });

      expect(task.endsAt).toBeUndefined();
    });

    it("finishes the task after gathering without gathering twice", () => {
      const world = worldWithTile("iron_deposit");
      const id = createRobot(world, nearTarget(), [gather()]);
      stopRepeating(world, id);

      runGather(world);
      const gathered = world.entities.get(id, "inventory").items.iron_ore
        ?.count;
      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id)).toEqual([]);
      expect(world.entities.get(id, "inventory").items.iron_ore?.count).toBe(
        gathered
      );
    });

    it("gathers nothing from a tile that drops nothing, and does not repeat", () => {
      const world = worldWithTile(barrenTile);
      const id = createRobot(world, nearTarget(), [gather()]);

      runGather(world);

      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
      expect(tasksOf(world, id)).toEqual([]);
    });

    it("gathers nothing while the target terrain is unloaded, and does not repeat", () => {
      const world = new World();
      const id = createRobot(world, nearTarget(), [gather(time.now)]);

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
      expect(tasksOf(world, id)).toEqual([]);
    });
  });

  describe("gatherEntity", () => {
    // A robot at the target, and another ordered to gather it from `from`.
    const gatherPair = (from: Vector<2>) => {
      const world = new World();
      const gatherer = createRobot(world, from);
      const gathered = createRobot(world, target.copy());
      queue(world, gatherer, gatherOf(gathered));
      return { world, gatherer, gathered };
    };

    it("sends the entity to within reach of the target's position", () => {
      const { world, gatherer } = gatherPair(Vector.zero(2));

      taskSystem({ world, dt: 1 });

      const destination = world.entities.get(gatherer, "destination");
      expect(destination.distTo(target)).toBeCloseTo(
        defaultDataConfig.tasks.radius,
        2
      );
      expect(destination.distTo(target)).toBeLessThan(
        defaultDataConfig.tasks.radius
      );
    });

    it("keeps its destination while the target stays put", () => {
      const { world, gatherer } = gatherPair(Vector.zero(2));
      taskSystem({ world, dt: 1 });
      const destination = world.entities.get(gatherer, "destination");

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(gatherer, "destination")).toBe(destination);
    });

    it("follows the target once it moves out of reach of the destination", () => {
      const { world, gatherer, gathered } = gatherPair(Vector.zero(2));
      taskSystem({ world, dt: 1 });
      const moved = Vector.create(20, 20);
      world.entities.add(gathered, "position", moved);

      taskSystem({ world, dt: 1 });

      expect(
        world.entities.get(gatherer, "destination").distTo(moved)
      ).toBeLessThan(defaultDataConfig.tasks.radius);
    });

    it("gathers the entity on the first tick in reach, removing it", () => {
      const { world, gatherer, gathered } = gatherPair(target.copy());

      taskSystem({ world, dt: 1 });

      expectOnlyGathered(world.entities.get(gatherer, "inventory"), "robot");
      expect(world.entities.optGet(gathered, "position")).toBeUndefined();
      expect(tasksOf(world, gatherer)).toEqual([]);
      expect(world.entities.optGet(gatherer, "destination")).toBeUndefined();
    });

    // The gathered robot comes later in the same tick, and must stay gone.
    it("skips an entity gathered earlier in the same tick", () => {
      const { world, gathered } = gatherPair(target.copy());
      queue(world, gathered, drop);

      taskSystem({ world, dt: 1 });

      expect(world.entities.optGet(gathered, "taskList")).toBeUndefined();
      expect(world.entities.optGet(gathered, "inventory")).toBeUndefined();
    });

    // A pair in reach, the gathered robot holding more than the gatherer does.
    const loadedPair = () => {
      const pair = gatherPair(target.copy());
      pair.world.entities.add(pair.gatherer, "inventory", {
        items: { log: { count: 1 } },
      });
      pair.world.entities.add(pair.gathered, "inventory", {
        items: { log: { count: 2 }, robot: { count: 3 } },
      });
      return pair;
    };

    it("merges the gathered entity's inventory into the gatherer's", () => {
      const { world, gatherer } = loadedPair();

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(gatherer, "inventory").items).toEqual({
        log: { count: 3 },
        robot: { count: 4 },
      });
    });

    it("leaves on the ground what the gatherer has no room for", () => {
      const { world, gatherer } = loadedPair();
      world.entities.add(gatherer, "inventory", {
        items: {},
        types: ["robot"],
      });

      taskSystem({ world, dt: 1 });

      const left = world.entities
        .query("canPickup")
        .map(id => world.entities.get(id, "inventory").items);
      expect(left).toEqual([{ log: { count: 2 } }]);
    });

    it("gathers an entity which has no inventory", () => {
      const { world, gatherer, gathered } = gatherPair(target.copy());
      world.entities.delete(gathered, "inventory");

      taskSystem({ world, dt: 1 });

      expectOnlyGathered(world.entities.get(gatherer, "inventory"), "robot");
    });

    it("drops it all on the ground for a gatherer with no inventory", () => {
      const { world, gatherer } = loadedPair();
      world.entities.delete(gatherer, "inventory");

      taskSystem({ world, dt: 1 });

      expect(world.entities.optGet(gatherer, "inventory")).toBeUndefined();
      const dropped = droppedIn(world);
      expect(dropped).toHaveLength(2);
      expect(dropped).toEqual(
        expect.arrayContaining([
          { items: { log: { count: 2 } } },
          // The one picked up, along with the three it held.
          { items: { robot: { count: 4 } } },
        ])
      );
    });

    it("does not gather the same entity twice", () => {
      const { world, gatherer } = gatherPair(target.copy());

      taskSystem({ world, dt: 1 });
      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, gatherer)).toEqual([]);
      expect(world.entities.get(gatherer, "inventory").items.robot?.count).toBe(
        1
      );
    });

    it("drops the task for good when the target no longer exists", () => {
      const { world, gatherer, gathered } = gatherPair(Vector.zero(2));
      world.entities.despawn(gathered);

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, gatherer)).toEqual([]);
      expect(world.entities.optGet(gatherer, "destination")).toBeUndefined();
    });

    it.each<[string, Inventory]>([
      ["a loaded", { items: { log: { count: 2 } } }],
      ["an empty", { items: {} }],
    ])("takes %s pile back, along with all it held", (_name, held) => {
      const world = new World();
      const pile = createPile(world, target.copy());
      world.entities.add(pile, "inventory", structuredClone(held));
      const gatherer = createPlayer(world, target.copy());
      world.entities.add(gatherer, "inventory", { items: {} });
      queue(world, gatherer, gatherOf(pile));

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(gatherer, "inventory").items).toEqual({
        ...held.items,
        rock: { count: pileGathered },
      });
      expect(world.entities.optGet(pile, "position")).toBeUndefined();
      expect(tasksOf(world, gatherer)).toEqual([]);
    });

    it("takes what the work under way on a pile holds, along with it", () => {
      const world = new World();
      const pile = createPile(world, target.copy());
      const recipe = findRecipeId();
      world.entities.add(pile, "process", {
        type: "active",
        recipe,
        progress: 0.5,
      });
      const gatherer = createPlayer(world, target.copy());
      world.entities.add(gatherer, "inventory", { items: {} });
      queue(world, gatherer, gatherOf(pile));

      taskSystem({ world, dt: 1 });

      const expected: Inventory = {
        items: { rock: { count: pileGathered } },
      };
      for (const item of getRecipe(recipe).inputs) {
        addItemToInventory(expected, item);
      }
      expect(world.entities.get(gatherer, "inventory")).toEqual(expected);
    });

    it.each([
      [
        "a player",
        (world: World) => createPlayer(world, target.copy()),
      ] as const,
      [
        "something of no type",
        (world: World) => world.entities.spawn({ position: target.copy() }),
      ] as const,
    ])("gathers nothing from %s", (_name, spawn) => {
      const world = new World();
      const gathered = spawn(world);
      const id = createRobot(world, target.copy(), [gatherOf(gathered)]);

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    });
  });

  describe("gatherStructure", () => {
    // A structure on a world position, plus the task that gathers it.
    const structureOf = (
      world: World,
      type: Exclude<StructureType, "conveyor">,
      [x, y]: [number, number] = [30, 40]
    ) => {
      world.structures.addStructureAt(x, y, { type, data: undefined });
      const [regionId, subTileId] = worldPosToRegionIds([x, y]);
      return {
        regionId,
        subTileId,
        position: Vector.create(...regionIdsToWorldPos(regionId, subTileId)),
        task: (endsAt?: number): GatherStructure => ({
          type: "gatherStructure",
          regionId,
          subTileId,
          endsAt,
        }),
      };
    };

    it.each<[number, number]>([
      [30, 40],
      [30.5, 40.5],
      [30.9375, 40.0625],
    ])(
      "sends the entity to within reach of a structure standing at %s, %s",
      (x, y) => {
        const world = new World();
        const { task } = structureOf(world, "tree", [x, y]);
        const start = Vector.zero(2);
        const id = createRobot(world, start.copy(), [task()]);

        taskSystem({ world, dt: 1 });

        // As far as it need go: just in reach, on the straight line there.
        const stands = Vector.create(x, y);
        const destination = world.entities.get(id, "destination");
        expect(destination.distTo(stands)).toBeCloseTo(
          defaultDataConfig.tasks.radius,
          2
        );
        expect(destination.distTo(stands)).toBeLessThan(
          defaultDataConfig.tasks.radius
        );
        expect(destination.distTo(start)).toBeLessThan(stands.distTo(start));
      }
    );

    it("does not set a new destination while one is pending", () => {
      const world = new World();
      const { task } = structureOf(world, "tree");
      const id = createRobot(world, Vector.zero(2), [task()]);
      const pending = Vector.create(1, 1);
      world.entities.add(id, "destination", pending);

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(id, "destination")).toBe(pending);
    });

    it("starts the timer in reach without gathering early", () => {
      const world = new World();
      const { position, task } = structureOf(world, "tree");
      const gathering = task();
      const id = createRobot(world, position.copy(), [gathering]);

      taskSystem({ world, dt: 1 });

      expect(gathering.endsAt).toBe(
        time.now + defaultDataConfig.tasks.duration
      );
      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });

    it.each([
      ["tree", "log"],
      ["cactus", "cactus"],
      ["mushroom", "mushroom"],
      ["fern", "fibre"],
    ] as const)(
      "gathers from a %s once the duration has elapsed",
      (type, item) => {
        const world = new World();
        const { position, task } = structureOf(world, type);
        const id = createRobot(world, position.copy(), [task()]);

        runGather(world);

        expectOnlyGathered(world.entities.get(id, "inventory"), item);
      }
    );

    it("gathers nothing from a structure that drops nothing", () => {
      const world = new World();
      const { position, task } = structureOf(world, "tree");
      world.structures.addStructureAt(30, 40, belt);
      const id = createRobot(world, position.copy(), [task()]);

      runGather(world);

      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    });

    it("removes the structure once it has been gathered", () => {
      const world = new World();
      const { position, task, regionId, subTileId } = structureOf(
        world,
        "tree"
      );
      createRobot(world, position.copy(), [task()]);

      runGather(world);

      expect(
        world.structures.optGetStructure(regionId, subTileId)
      ).toBeUndefined();
    });

    it("keeps the structure until it has been gathered", () => {
      const world = new World();
      const { position, task, regionId, subTileId } = structureOf(
        world,
        "tree"
      );
      createRobot(world, position.copy(), [task()]);

      taskSystem({ world, dt: 0 });
      taskSystem({ world, dt: defaultDataConfig.tasks.duration / 2 });

      expect(
        world.structures.optGetStructure(regionId, subTileId)
      ).toBeDefined();
    });

    describe("changed regions", () => {
      it("marks the region it was in dirty once gathered, and only that one", () => {
        const world = new World();
        const { position, task, regionId } = structureOf(world, "tree");
        world.structures.addStructureAt(
          30 + defaultDataConfig.world.regionSideLength,
          40,
          {
            type: "cactus",
            data: undefined,
          }
        );
        createRobot(world, position.copy(), [task()]);
        world.flushAllDirtyRegions();

        runGather(world);

        expect(world.flushAllDirtyRegions()).toEqual([regionId]);
      });

      it("leaves the region clean until the structure has been gathered", () => {
        const world = new World();
        const { position, task } = structureOf(world, "tree");
        createRobot(world, position.copy(), [task()]);
        world.flushAllDirtyRegions();

        taskSystem({ world, dt: defaultDataConfig.tasks.duration / 2 });

        expect(world.flushAllDirtyRegions()).toEqual([]);
      });

      it("leaves a region clean when its structure is already gone", () => {
        const world = new World();
        const { position, task, regionId, subTileId } = structureOf(
          world,
          "tree"
        );
        createRobot(world, position.copy(), [task()]);
        world.structures.deleteStructure(regionId, subTileId);
        world.flushAllDirtyRegions();

        taskSystem({ world, dt: defaultDataConfig.tasks.duration });

        expect(world.flushAllDirtyRegions()).toEqual([]);
      });
    });

    it("does not repeat the task once the structure has been gathered", () => {
      const world = new World();
      const { position, task } = structureOf(world, "tree");
      const id = createRobot(world, position.copy(), [task()]);
      const { mode } = world.entities.get(id, "taskList");

      runGather(world);

      expect(mode).toBe("loop");
      expect(tasksOf(world, id)).toEqual([]);
    });

    it("drops the task for good when the structure no longer exists", () => {
      const world = new World();
      const { task } = structureOf(new World(), "tree");
      const id = createRobot(world, Vector.zero(2), [task()]);

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id)).toEqual([]);
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });
  });

  describe("dropInventory", () => {
    const robotHolding = (world: World, position: Vector<2>) => {
      const id = createRobot(world, position, [drop]);
      world.entities.get(id, "inventory").items.log = { count: 2 };
      return id;
    };

    it("sends the entity to within reach of the drop target", () => {
      const world = new World();
      const id = robotHolding(world, Vector.zero(2));

      taskSystem({ world, dt: 1 });

      expect(
        world.entities.get(id, "destination").distTo(centre())
      ).toBeLessThan(defaultDataConfig.tasks.radius);
      expect(
        Object.keys(world.entities.get(id, "inventory").items)
      ).toHaveLength(1);
    });

    it("does not set a new destination while one is pending", () => {
      const world = new World();
      const id = robotHolding(world, Vector.zero(2));
      const pending = Vector.create(1, 1);
      world.entities.add(id, "destination", pending);

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(id, "destination")).toBe(pending);
    });

    it("finishes straight away without an inventory", () => {
      const world = new World();
      const id = robotHolding(world, Vector.zero(2));
      world.entities.delete(id, "inventory");
      stopRepeating(world, id);

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id)).toEqual([]);
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });

    it("drops everything as pickable items once in reach", () => {
      const world = new World();
      const id = robotHolding(world, nearTarget());

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
      const dropped = world.entities.query("canPickup");
      expect(dropped).toHaveLength(1);
      const [item] = dropped;
      expect(world.entities.get(item ?? id, "inventory")).toEqual({
        items: { log: { count: 2 } },
      });
      expect(world.entities.get(item ?? id, "pickupDenied")).toBe(id);
    });
  });

  describe("placeItem", () => {
    let allow: (() => void) | undefined;

    afterEach(() => {
      allow?.();
      allow = undefined;
    });

    const placer = (position: Vector<2>, count: number = 1) => {
      const world = new World();
      const task = placing();
      const id = createRobot(world, position, [task]);
      if (count > 0) {
        world.entities.get(id, "inventory").items[placeableType] = { count };
      }
      const held = () =>
        world.entities.get(id, "inventory").items[placeableType]?.count ?? 0;
      const placed = () =>
        world.entities.query("position").filter(other => other !== id);
      return { world, id, task, held, placed };
    };

    it("sends the entity to within the place radius of the target", () => {
      const { world, id, held, placed } = placer(Vector.zero(2));

      taskSystem({ world, dt: 1 });

      const distance = world.entities.get(id, "destination").distTo(target);
      expect(distance).toBeCloseTo(defaultDataConfig.placing.radius, 2);
      expect(distance).toBeLessThan(defaultDataConfig.placing.radius);
      expect(placed()).toEqual([]);
      expect(held()).toBe(1);
    });

    it("does not set a new destination while one is pending", () => {
      const { world, id } = placer(Vector.zero(2));
      const pending = Vector.create(1, 1);
      world.entities.add(id, "destination", pending);

      taskSystem({ world, dt: 1 });

      expect(world.entities.get(id, "destination")).toBe(pending);
    });

    it("places nothing without an inventory", () => {
      const { world, id, placed } = placer(nearTarget());
      world.entities.delete(id, "inventory");

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id)).toEqual([]);
      expect(placed()).toEqual([]);
    });

    it("places the item once it arrives at the destination it was sent to", () => {
      const { world, id, placed } = placer(Vector.zero(2));

      taskSystem({ world, dt: 1 });
      world.entities.add(id, "position", world.entities.get(id, "destination"));
      world.entities.delete(id, "destination");
      taskSystem({ world, dt: 1 });

      expect(placed()).toHaveLength(1);
    });

    it("places it on the target from anywhere within the radius", () => {
      const from = target.copy().sub([defaultDataConfig.placing.radius, 0]);
      const { world, id, task, placed } = placer(from);

      taskSystem({ world, dt: 1 });

      const [other] = placed();
      const position = world.entities.get(other ?? id, "position");
      expect(position).toEqual(task.target);
      expect(position).not.toBe(task.target);
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });

    it("takes the last of the item out of the inventory", () => {
      const { world, id } = placer(nearTarget());

      taskSystem({ world, dt: 1 });

      expect(
        world.entities.get(id, "inventory").items[placeableType]
      ).toBeUndefined();
    });

    it("takes only one of the item", () => {
      const { world, held } = placer(nearTarget(), 3);

      taskSystem({ world, dt: 1 });

      expect(held()).toBe(2);
    });

    it("does not repeat, having used up its spot", () => {
      const { world, id, placed } = placer(nearTarget(), 2);
      const { mode } = world.entities.get(id, "taskList");

      taskSystem({ world, dt: 1 });
      taskSystem({ world, dt: 1 });

      expect(mode).toBe("loop");
      expect(tasksOf(world, id)).toEqual([]);
      expect(placed()).toHaveLength(1);
    });

    it("drops the task when there is none of the item to place", () => {
      const { world, id, placed } = placer(Vector.zero(2), 0);

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id)).toEqual([]);
      expect(placed()).toEqual([]);
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });

    it("drops the task when the spot refuses the item", () => {
      const { world, id, held, placed } = placer(nearTarget());
      allow = refuseEverywhere();

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id)).toEqual([]);
      expect(placed()).toEqual([]);
      expect(held()).toBe(1);
    });
  });

  describe("placing a pile", () => {
    // A player in reach of a free tile, holding `count` of what piles are made
    // of, and ordered to put one down on it.
    const builder = (count: number) => {
      const world = worldWithTile("iron_deposit");
      const id = createPlayer(world, target.copy());
      world.entities.add(id, "inventory", {
        items: { [pileItem]: { count } },
      });
      queue(world, id, placing(pileItem));
      const held = () =>
        world.entities.get(id, "inventory").items[pileItem]?.count ?? 0;
      const piles = () =>
        world.entities
          .query("type")
          .filter(pile => world.entities.get(pile, "type") === "pile");
      return { world, id, held, piles };
    };

    it.each([0, 3])("uses up its cost, leaving the %s spare", spare => {
      const { world, held, piles } = builder(pileCost + spare);

      taskSystem({ world, dt: 1 });

      expect(piles()).toHaveLength(1);
      expect(held()).toBe(spare);
    });

    it("is dropped, using nothing, with too little to make one", () => {
      const { world, id, held, piles } = builder(pileCost - 1);

      taskSystem({ world, dt: 1 });

      expect(piles()).toEqual([]);
      expect(held()).toBe(pileCost - 1);
      expect(tasksOf(world, id)).toEqual([]);
    });
  });

  describe("workProcess", () => {
    const { duration } =
      defaultDataConfig.processing.processors.get("pile") ??
      raise(new Error("A pile processes nothing"));
    const dt = duration / 4;

    const progressNow = (world: World, processor: EntityId) => {
      const process = world.entities.get(processor, "process");
      return process.type === "active"
        ? progressOf(process, time.now)
        : raise(new Error("Not working"));
    };

    const recipe = findRecipeId();

    // A pile with work under way, which is `progress` done.
    const withProcess = (progress = 0) => {
      const world = new World();
      const processor = createPile(world, target.copy());
      world.entities.add(processor, "process", {
        type: "active",
        recipe,
        progress,
      });
      return { world, processor };
    };

    // A pile with a recipe queued, holding `held` of each of its materials.
    const withQueued = (held: number) => {
      const world = new World();
      const processor = createPile(world, target.copy());
      const inventory: Inventory = { items: {} };
      for (const { type: tpe } of getRecipe(recipe).inputs) {
        inventory.items[tpe] = { count: held };
      }
      world.entities.add(processor, "inventory", inventory);
      world.entities.add(processor, "process", { type: "queued", recipe });
      return { world, processor, recipe };
    };

    const addWorker = (
      world: World,
      processor: EntityId,
      position = centre()
    ) => {
      const worker = createPlayer(world, position);
      queue(world, worker, { type: "workProcess", processor });
      return worker;
    };

    it("sends a worker out of reach towards the processor, adding nothing yet", () => {
      const { world, processor } = withProcess();
      const worker = addWorker(world, processor, Vector.zero(2));

      taskSystem({ world, dt });

      expect(world.entities.optGet(worker, "destination")).toBeDefined();
      expect(progressNow(world, processor)).toBe(0);
    });

    it("sets the pace once a worker is in reach, which the work follows", () => {
      const { world, processor } = withProcess();
      addWorker(world, processor);

      taskSystem({ world, dt: 0 });
      const joined = time.now;
      taskSystem({ world, dt });
      taskSystem({ world, dt });

      expect(progressNow(world, processor)).toBeCloseTo(0.5);
      expect(world.entities.get(processor, "process")).toMatchObject({
        progress: 0,
        pace: { at: joined, endsAt: joined + duration },
      });
    });

    it("sends nothing more while the workers stay the same", () => {
      const { world, processor } = withProcess();
      addWorker(world, processor);
      taskSystem({ world, dt: 0 });
      world.entities.flushDirtyEntities();

      taskSystem({ world, dt });

      expect(world.entities.flushDirtyEntities()).not.toContain(processor);
    });

    // Each worker adds less than the one before: the nth adds 1/n of the first.
    it.each([
      [1, 1],
      [2, 1.5],
      [3, 1.83],
      [4, 2.08],
    ])("with %s workers, works %s times as fast as one", (workers, speed) => {
      const { world, processor } = withProcess();
      for (let i = 0; i < workers; i++) addWorker(world, processor);

      taskSystem({ world, dt: 0 });
      taskSystem({ world, dt });

      expect(progressNow(world, processor)).toBeCloseTo(0.25 * speed, 2);
    });

    it("never takes the progress past done", () => {
      const { world, processor } = withProcess(0.9);
      addWorker(world, processor);

      taskSystem({ world, dt: 0 });
      taskSystem({ world, dt: duration });

      expect(progressNow(world, processor)).toBe(1);
    });

    it("sets the pace anew as each worker joins", () => {
      const { world, processor } = withProcess();
      addWorker(world, processor);
      taskSystem({ world, dt: 0 });
      taskSystem({ world, dt });

      addWorker(world, processor);
      taskSystem({ world, dt: 0 });

      const process = world.entities.get(processor, "process");
      expect(process).toMatchObject({ type: "active" });
      expect(process.type === "active" && process.pace?.workers.size).toBe(2);
      expect(progressNow(world, processor)).toBeCloseTo(0.25);
    });

    it("is done when the processor is idle", () => {
      const { world, processor } = withProcess();
      const worker = addWorker(world, processor);
      world.entities.add(worker, "taskList", {
        ...world.entities.get(worker, "taskList"),
        mode: "once",
      });
      world.entities.add(processor, "process", IDLE_PROCESS);

      taskSystem({ world, dt });

      expect(tasksOf(world, worker)).toEqual([]);
    });

    it("waits while a building has nothing to make", () => {
      const { world, processor } = withProcess();
      const worker = addWorker(world, processor);
      world.entities.add(worker, "taskList", {
        ...world.entities.get(worker, "taskList"),
        mode: "once",
      });
      world.entities.add(
        processor,
        "type",
        [...defaultDataConfig.processing.construction.keys()][0] ??
          raise(new Error("Nothing can be built"))
      );
      world.entities.add(processor, "process", IDLE_PROCESS);

      taskSystem({ world, dt });

      expect(tasksOf(world, worker)).toHaveLength(1);
    });

    it("is done when what it works on is no processor", () => {
      const { world, processor } = withProcess();
      const worker = addWorker(world, processor);
      world.entities.add(worker, "taskList", {
        ...world.entities.get(worker, "taskList"),
        mode: "once",
      });
      world.entities.add(
        processor,
        "type",
        allEntityTypes.find(
          type => !defaultDataConfig.processing.processors.has(type)
        ) ?? raise(new Error("Every type is a processor"))
      );

      taskSystem({ world, dt });

      expect(tasksOf(world, worker)).toEqual([]);
    });

    it("starts a queued recipe once its materials are held, taking them", () => {
      const { world, processor, recipe } = withQueued(10);
      addWorker(world, processor);

      taskSystem({ world, dt: 0 });
      taskSystem({ world, dt });

      expect(progressNow(world, processor)).toBeCloseTo(0.25);
      const inventory = world.entities.get(processor, "inventory");
      for (const { type: tpe, count } of getRecipe(recipe).inputs) {
        expect(inventory.items[tpe]?.count).toBe(10 - count);
      }
    });

    it("is done, starting nothing, when a queued recipe lacks materials", () => {
      const { world, processor, recipe } = withQueued(0);
      const worker = addWorker(world, processor);
      world.entities.add(worker, "taskList", {
        ...world.entities.get(worker, "taskList"),
        mode: "once",
      });

      taskSystem({ world, dt });

      expect(tasksOf(world, worker)).toEqual([]);
      expect(world.entities.get(processor, "process")).toEqual({
        type: "queued",
        recipe,
      });
    });

    it("is kept in a repeating list while the processor is idle", () => {
      const world = new World();
      const processor = createPile(world, target.copy());
      const task: WorkProcess = { type: "workProcess", processor };
      const worker = addWorker(world, processor);

      taskSystem({ world, dt });

      expect(tasksOf(world, worker)).toEqual([task]);
    });

    it("is refused to a robot working a pile", () => {
      const world = new World();
      const processor = createPile(world, target.copy());
      world.entities.add(processor, "process", { type: "queued", recipe });
      const robot = createRobot(world, centre(), [
        { type: "workProcess", processor },
      ]);

      taskSystem({ world, dt });

      expect(tasksOf(world, robot)).toEqual([]);
    });

    it("is dropped from a repeating list when the processor is gone", () => {
      const world = new World();
      const processor = createPile(world, target.copy());
      const robot = createRobot(world, centre(), [
        { type: "workProcess", processor },
      ]);
      world.entities.despawn(processor);

      taskSystem({ world, dt });

      expect(tasksOf(world, robot)).toEqual([]);
    });

    it("is done when the processor is gone", () => {
      const { world, processor } = withProcess();
      const worker = addWorker(world, processor);
      world.entities.despawn(processor);

      taskSystem({ world, dt });

      expect(tasksOf(world, worker)).toEqual([]);
    });
  });

  describe("task list", () => {
    it("moves a finished task to the back when repeating", () => {
      const world = new World();
      const id = createRobot(world, nearTarget(), [drop, gather()]);

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id).map(({ type }) => type)).toEqual([
        "gatherTile",
        "dropInventory",
      ]);
    });

    it("keeps the id of a repeated task", () => {
      const world = new World();
      const id = createRobot(world, nearTarget(), [drop, gather()]);
      const { tasks } = world.entities.get(id, "taskList");
      const [first, second] = tasks.keys();

      taskSystem({ world, dt: 1 });

      expect([...tasks.keys()]).toEqual([second, first]);
    });

    it("keeps a task at the front until it is finished", () => {
      const world = new World();
      const id = createRobot(world, Vector.zero(2), [drop, gather()]);

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id).map(({ type }) => type)).toEqual([
        "dropInventory",
        "gatherTile",
      ]);
    });

    it("clears the gather end time when a finished task is repeated", () => {
      const world = worldWithTile("iron_deposit");
      const id = createRobot(world, nearTarget(), [gather()]);

      runGather(world);

      expect(tasksOf(world, id)).toEqual([gather()]);
    });

    it("gathers again on every lap of a repeating list", () => {
      const world = worldWithTile("iron_deposit");
      const id = createRobot(world, nearTarget(), [gather(), drop]);
      const inventory = world.entities.get(id, "inventory");

      for (let lap = 0; lap < 2; lap++) {
        runGather(world); // gather
        taskSystem({ world, dt: 1 }); // drop
      }

      expect(inventory).toEqual({ items: {} });
      const dropped = world.entities
        .query("canPickup", "inventory")
        .map(item => world.entities.get(item, "inventory").items.iron_ore);
      expect(dropped).toHaveLength(2);
      for (const stack of dropped) {
        expect(stack?.count).toBeGreaterThan(0);
      }
    });

    it("works on the latest order only, in place of the ones before", () => {
      const world = worldWithTile("iron_deposit");
      const id = createRobot(world, nearTarget());
      const latest = Vector.create(1, 1);
      for (const position of [target.copy(), latest.copy()]) {
        handleTaskAction(world, id, id, {
          type: "add",
          tasks: [{ ...gather(), target: position }],
        });
      }
      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id)).toEqual([
        { type: "gatherTile", target: latest, endsAt: undefined },
      ]);
      // Off to the latest target, not gathering where it already stands.
      expect(
        world.entities.get(id, "destination").distTo(latest.copy().add(0.5))
      ).toBeLessThan(defaultDataConfig.tasks.radius);
    });

    it("discards a finished task when not repeating", () => {
      const world = new World();
      const id = createRobot(world, nearTarget(), [drop, gather()]);
      stopRepeating(world, id);

      taskSystem({ world, dt: 1 });

      expect(tasksOf(world, id).map(({ type }) => type)).toEqual([
        "gatherTile",
      ]);
    });

    it("does nothing for an empty task list", () => {
      const world = new World();
      const id = createRobot(world);

      taskSystem({ world, dt: 1 });

      expect(world.entities.optGet(id, "destination")).toBeUndefined();
      expect(tasksOf(world, id)).toEqual([]);
    });

    it("throws on a task it does not know", () => {
      const world = new World();
      const id = createRobot(world);
      queue(world, id, unknownTask);

      expect(() => {
        taskSystem({ world, dt: 1 });
      }).toThrow(TypeError);
    });

    describe("changed entities", () => {
      const robotInReach = () => {
        const world = worldWithTile("iron_deposit");
        const id = createRobot(world, nearTarget(), [gather()]);
        world.entities.flushDirtyEntities();
        return { world, id };
      };

      it("marks the entity dirty when its timer starts", () => {
        const { world, id } = robotInReach();

        taskSystem({ world, dt: 1 });

        expect(world.entities.flushDirtyEntities()).toEqual([id]);
      });

      it("leaves the entity clean while its timer runs", () => {
        const { world } = robotInReach();
        taskSystem({ world, dt: 0 });
        world.entities.flushDirtyEntities();

        taskSystem({ world, dt: defaultDataConfig.tasks.duration / 2 });

        expect(world.entities.flushDirtyEntities()).toEqual([]);
      });

      it("marks the entity dirty when the task finishes", () => {
        const { world, id } = robotInReach();
        taskSystem({ world, dt: 0 });
        world.entities.flushDirtyEntities();

        taskSystem({ world, dt: defaultDataConfig.tasks.duration });

        expect(world.entities.flushDirtyEntities()).toEqual([id]);
      });

      it("marks the entity dirty when its timer is dropped", () => {
        const { world, id } = robotInReach();
        taskSystem({ world, dt: 0 });
        world.entities.add(id, "position", Vector.zero(2));
        world.entities.flushDirtyEntities();

        taskSystem({ world, dt: 1 });

        expect(world.entities.flushDirtyEntities()).toContain(id);
      });

      it("leaves an entity with no tasks clean", () => {
        const world = new World();
        createRobot(world);
        world.entities.flushDirtyEntities();

        taskSystem({ world, dt: 1 });

        expect(world.entities.flushDirtyEntities()).toEqual([]);
      });
    });

    it("ignores entities without a task list", () => {
      const world = new World();
      const id = createPlayer(world, nearTarget());

      taskSystem({ world, dt: 1 });

      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });
  });
});

describe("isValidTask", () => {
  // An id no entity in these worlds is given.
  const nobody = unsafeEntityId(1000);
  const isValid = (world: World, task: Task) =>
    isValidTask(world, nobody, task);

  it("allows a pile only on a tile which can take one", () => {
    const world = worldWithTile("iron_deposit");
    expect(isValid(world, placing(pileItem))).toBe(true);

    createPile(world, target.copy());

    expect(isValid(world, placing(pileItem))).toBe(false);
  });

  it("allows gathering only a tile that drops something", () => {
    expect(isValid(worldWithTile("iron_deposit"), gather())).toBe(true);
    expect(isValid(worldWithTile(barrenTile), gather())).toBe(false);
    expect(isValid(new World(), gather())).toBe(false);
  });

  it("never queues placing or a drop on the spot again", () => {
    const world = new World();

    expect(isValidTask(world, nobody, placing(), true)).toBe(false);
    expect(isValidTask(world, nobody, { type: "dropInventory" }, true)).toBe(
      false
    );
    expect(isValidTask(world, nobody, drop, true)).toBe(true);
  });

  it("queues a transfer again for a robot, but not for a player", () => {
    const world = new World();
    const task: Task = {
      type: "transferInventory",
      targetId: createPile(world, target.copy()),
      direction: "give",
    };

    expect(isValidTask(world, createRobot(world), task, true)).toBe(true);
    expect(isValidTask(world, createPlayer(world), task, true)).toBe(false);
  });

  it("allows nothing to gather or transfer with itself", () => {
    const world = new World();
    const robot = createRobot(world);

    expect(isValidTask(world, robot, gatherOf(robot))).toBe(false);
    expect(
      isValidTask(world, robot, {
        type: "transferInventory",
        targetId: robot,
        direction: "give",
      })
    ).toBe(false);
  });

  it("allows gathering only a structure that drops something", () => {
    const world = new World();
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    const task: GatherStructure = {
      type: "gatherStructure",
      regionId,
      subTileId,
      endsAt: undefined,
    };

    expect(isValid(world, task)).toBe(false);
    world.structures.addStructureAt(30, 40, belt);
    expect(isValid(world, task)).toBe(false);
    world.structures.addStructureAt(30, 40, { type: "tree", data: undefined });
    expect(isValid(world, task)).toBe(true);
  });

  it("allows gathering only an entity that drops something", () => {
    const world = new World();
    const robot = createRobot(world);
    const player = createPlayer(world);

    expect(isValid(world, gatherOf(robot))).toBe(true);
    expect(isValid(world, gatherOf(player))).toBe(false);
    const pile = createPile(world, target.copy());
    expect(isValid(world, gatherOf(pile))).toBe(true);
    world.entities.despawn(robot);
    expect(isValid(world, gatherOf(robot))).toBe(false);
  });

  it("allows working only an entity which can process", () => {
    const world = new World();
    const processor = createPile(world, target.copy());
    const other = world.entities.spawn({ position: target.copy() });
    const workOn = (id: EntityId): WorkProcess => ({
      type: "workProcess",
      processor: id,
    });

    expect(isValid(world, workOn(processor))).toBe(true);
    expect(isValid(world, workOn(other))).toBe(false);
  });

  it("always allows dropping the inventory", () => {
    expect(isValid(new World(), drop)).toBe(true);
  });

  it("allows placing only a placeable item, where the spot allows it", () => {
    const other =
      itemTypes.find(tpe => !placeables.has(tpe)) ??
      raise(new Error("Everything can be placed"));

    expect(isValid(new World(), placing())).toBe(true);
    expect(isValid(new World(), placing(other))).toBe(false);
    const allow = refuseEverywhere();
    expect(isValid(new World(), placing())).toBe(false);
    allow();
  });

  it("throws on a task it does not know", () => {
    expect(() => isValid(new World(), unknownTask)).toThrow(
      "Value not exhausted"
    );
  });
});
