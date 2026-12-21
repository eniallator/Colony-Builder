import {
  allEntityTypes,
  dropInventory,
  facingToVec,
  getDataConfig,
  getRecipe,
  IDLE_PROCESS,
  itemTypes,
  plantTypes,
  portsOfEntity,
  setDataConfig,
  structureTypes,
  TILE_BOUNDS,
  unsafeEntityId,
  World,
  type ActiveProcess,
  type Components,
  type EntityId,
  type EntityType,
  type Inventory,
  type ItemType,
  type Port,
  type Pos,
  type RecipeId,
  type StructureType,
  type TaskList,
} from "@colony-builder/shared";
import {
  findRecipeId,
  taskListOf,
  timeStep,
} from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ServerSystem } from "../system/types.ts";
import { tendField } from "./farm.ts";
import { pacedBy, workDurationOf } from "./pace.ts";
import { outputSystem, portSystem, processSystem } from "./system.ts";
import { yieldItems } from "./yield.ts";

// Where things are dropped and put is not under test here, nor the pace.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  dropInventory: vi.fn(),
  portsOfEntity: vi.fn(),
}));
vi.mock("./farm.ts", () => ({ tendField: vi.fn() }));
vi.mock("./pace.ts", () => ({ pacedBy: vi.fn(), workDurationOf: vi.fn() }));
vi.mock("./yield.ts", () => ({ yieldItems: vi.fn() }));

const { conveyor, processing, tasks } = getDataConfig();
const recipe = findRecipeId();
const duration = 10;
const position: Pos = [5, 5];
const portIn: Pos = [10, 10];
const portOut: Pos = [12, 10];
// A port taking items in at `portIn`, and one putting them out at `portOut`.
const ports: Port[] = [
  { kind: "input", side: "left", inside: portIn },
  {
    kind: "output",
    side: "right",
    inside: vector.sub(portOut, facingToVec.right),
  },
];
const builtType =
  typedKeys(processing.construction).find(
    (type): type is Exclude<EntityType, "site"> => type !== "site"
  ) ?? raise(new Error("Nothing can be built"));

const time = timeStep(1);

beforeEach(() => {
  vi.mocked(dropInventory).mockReset();
  vi.mocked(yieldItems).mockReset();
  vi.mocked(portsOfEntity).mockReset().mockReturnValue([]);
  vi.mocked(workDurationOf).mockReset().mockReturnValue(duration);
  vi.mocked(pacedBy)
    .mockReset()
    .mockImplementation((process, workers, length, now) => ({
      ...process,
      pace: { at: now, endsAt: now + length, workers },
    }));
});

const run = (world: World, system: ServerSystem = processSystem) => {
  system({ world, time, players: new Map(), lastPositions: new Map() });
};

const processOf = (world: World, id: EntityId) =>
  world.entities.get(id, "process");

describe("processSystem", () => {
  const spawnProcessing = (world: World, process: ActiveProcess) =>
    world.entities.spawn({ position, process });

  const finished: ActiveProcess = { type: "crafting", recipe, progress: 1 };

  it("queues the recipe again once it's made, giving out its outputs", () => {
    const world = new World();
    const id = spawnProcessing(world, finished);

    run(world);

    expect(processOf(world, id)).toEqual({ type: "queued", recipe });
    expect(yieldItems).toHaveBeenCalledExactlyOnceWith(
      world,
      id,
      getRecipe(recipe).outputs
    );
  });

  it("leaves a process which isn't finished", () => {
    const world = new World();
    const process: ActiveProcess = { ...finished, progress: 0.5 };
    const id = spawnProcessing(world, process);

    run(world);

    expect(processOf(world, id)).toEqual(process);
    expect(yieldItems).not.toHaveBeenCalled();
  });

  it.each([
    ["idle", IDLE_PROCESS],
    ["queued", { type: "queued", recipe }],
  ] as const)("leaves a process which is %s", (_name, process) => {
    const world = new World();
    const id = world.entities.spawn({ position, process });

    run(world);

    expect(processOf(world, id)).toBe(process);
    expect(yieldItems).not.toHaveBeenCalled();
  });

  it("finishes no recipe while being taken apart", () => {
    const world = new World();
    const id = world.entities.spawn({
      position,
      process: { type: "dismantling", progress: 0, previous: finished },
    });

    run(world);

    expect(yieldItems).not.toHaveBeenCalled();
    expect(processOf(world, id).type).toBe("dismantling");
  });

  it("turns a finished site into what it was building, with nothing to make yet", () => {
    const world = new World();
    const [kept] = itemTypes;
    const id = world.entities.spawn({
      type: "site",
      position,
      process: finished,
      result: { type: builtType },
      inventory: { items: { [kept]: { count: 1 } }, types: [] },
    });

    run(world);

    expect(world.entities.get(id, "type")).toBe(builtType);
    expect(world.entities.optGet(id, "result")).toBeUndefined();
    expect(processOf(world, id)).toBe(IDLE_PROCESS);
    // What it held stays with it, under the building's limits.
    expect(world.entities.get(id, "inventory")).toEqual({
      items: { [kept]: { count: 1 } },
      limits: {
        type: "total",
        total: getDataConfig().items.buildingCapacity,
      },
    });
    expect(yieldItems).not.toHaveBeenCalled();
  });

  it("tends a field once a farm's work is done, giving out what it gets", () => {
    const world = new World();
    const [plant] = plantTypes;
    const [type] = itemTypes;
    const picked = { type, count: 2 };
    vi.mocked(tendField).mockReturnValue([picked]);
    const id = world.entities.spawn({
      position,
      process: { type: "farming", plant, progress: 1 },
    });

    run(world);

    expect(tendField).toHaveBeenCalledExactlyOnceWith(
      world,
      id,
      plant,
      time.now
    );
    expect(yieldItems).toHaveBeenCalledExactlyOnceWith(world, id, [picked]);
    expect(processOf(world, id)).toEqual({
      type: "farming",
      plant,
      progress: 0,
    });
  });

  describe("pace", () => {
    const paced = (workers: EntityId[], endsAt: number) => {
      const world = new World();
      const process: ActiveProcess = {
        type: "crafting",
        recipe,
        progress: 0,
        pace: { at: time.now - 1, endsAt, workers: new Set(workers) },
      };
      const id = spawnProcessing(world, process);
      return { world, id, process };
    };

    // An entity at `at` which has `list`, working nothing else.
    const workerAt = (world: World, at: Pos, list: TaskList) =>
      world.entities.spawn({ position: at, taskList: list });

    const working = (id: EntityId, mode?: TaskList["mode"]) =>
      taskListOf([{ type: "workProcess", processor: id }], mode);

    it("finishes work once the clock reaches the end of it", () => {
      const { world, id } = paced([], time.now);

      run(world);

      expect(processOf(world, id)).toEqual({ type: "queued", recipe });
    });

    it("leaves work whose end is yet to come", () => {
      const { world, id, process } = paced([], time.now + 1);

      run(world);

      expect(processOf(world, id)).toBe(process);
    });

    it("keeps a worker who is still at it", () => {
      const { world, id } = paced([], time.now + 10);
      const worker = workerAt(world, position, working(id));
      world.entities.add(id, "process", {
        type: "crafting",
        recipe,
        progress: 0,
        pace: {
          at: time.now - 1,
          endsAt: time.now + 10,
          workers: new Set([worker]),
        },
      });
      const before = processOf(world, id);

      run(world);

      expect(pacedBy).not.toHaveBeenCalled();
      expect(processOf(world, id)).toBe(before);
    });

    it("lets go of a worker who has gone", () => {
      const { world, id, process } = paced([unsafeEntityId(99)], time.now + 10);

      run(world);

      expect(pacedBy).toHaveBeenCalledExactlyOnceWith(
        process,
        new Set(),
        duration,
        time.now
      );
      expect(processOf(world, id)).toEqual(
        vi.mocked(pacedBy).mock.results[0]?.value
      );
    });

    it.each([
      ["has no tasks", (_id: EntityId) => taskListOf()],
      ["is at rest", (id: EntityId) => working(id, "rest")],
      [
        "is on to another task",
        (_id: EntityId) => taskListOf([{ type: "dropInventory" }]),
      ],
    ])("lets go of a worker who %s", (_name, listFor) => {
      const { world, id } = paced([], time.now + 10);
      const worker = workerAt(world, position, listFor(id));
      const stay = workerAt(world, position, working(id));
      world.entities.add(id, "process", {
        type: "crafting",
        recipe,
        progress: 0,
        pace: {
          at: time.now - 1,
          endsAt: time.now + 10,
          workers: new Set([worker, stay]),
        },
      });

      run(world);

      expect(vi.mocked(pacedBy).mock.calls[0]?.[1]).toEqual(new Set([stay]));
    });

    it("lets go of a worker who is out of reach", () => {
      const { world, id } = paced([], time.now + 10);
      const far = workerAt(
        world,
        vector.add(position, [tasks.radius * 2, 0]),
        working(id)
      );
      world.entities.add(id, "process", {
        type: "crafting",
        recipe,
        progress: 0,
        pace: {
          at: time.now - 1,
          endsAt: time.now + 10,
          workers: new Set([far]),
        },
      });

      run(world);

      expect(vi.mocked(pacedBy).mock.calls[0]?.[1]).toEqual(new Set());
    });

    it("leaves the workers alone for work with no duration", () => {
      vi.mocked(workDurationOf).mockReturnValue(undefined);
      const { world } = paced([unsafeEntityId(99)], time.now + 10);

      run(world);

      expect(pacedBy).not.toHaveBeenCalled();
    });
  });
});

describe("outputSystem", () => {
  const config = getDataConfig();
  const [
    raw,
    part = raise(new Error("Too few items")),
    product = raise(new Error("Too few items")),
  ] = itemTypes;
  const [plant] = plantTypes;
  const [harvested = raise(new Error("The plant gives nothing"))] =
    config.drops.structures[plant] ?? [];
  const harvest = harvested.type;

  // Types other than a farm's: one which processes, and one which doesn't.
  const [
    maker = raise(new Error("No types")),
    idle = raise(new Error("Too few types")),
  ] = allEntityTypes.filter(type => type !== "farm");
  const [first, second] = [0 as RecipeId, 1 as RecipeId];

  // The maker makes `part` from `raw`, and `product` from `part`.
  beforeEach(() => {
    const one = (type: ItemType) => [{ type, count: 1 }];
    setDataConfig({
      ...config,
      processing: {
        recipes: [
          { inputs: one(raw), outputs: one(part) },
          { inputs: one(part), outputs: one(product) },
        ],
        processors: { [maker]: { duration, recipes: [first, second] } },
        construction: {},
      },
    });
    vi.mocked(portsOfEntity).mockReturnValue(ports);
  });

  afterEach(() => {
    setDataConfig(config);
  });

  const holding = (
    types: ItemType[],
    process: Components["process"] = IDLE_PROCESS,
    type: EntityType = maker
  ) => {
    const world = new World();
    const inventory: Inventory = { items: {} };
    for (const item of types) inventory.items[item] = { count: 2 };
    const id = world.entities.spawn({
      type,
      process,
      inventory,
      ports: { inputs: [], output: { tile: [0, 0], side: "right" } },
    });
    return { world, id };
  };

  const fed = () =>
    vi.mocked(dropInventory).mock.calls.map(call => call[4]?.[0]?.type);

  it("puts all of one thing it has made outside its output port", () => {
    const { world, id } = holding([part]);

    run(world, outputSystem);

    expect(dropInventory).toHaveBeenCalledExactlyOnceWith(
      world.entities.get(id, "inventory"),
      portOut,
      world,
      id,
      [{ type: part, count: Infinity }]
    );
  });

  it("puts out what a farm harvests", () => {
    const { world } = holding([harvest], IDLE_PROCESS, "farm");

    run(world, outputSystem);

    expect(fed()).toEqual([harvest]);
  });

  it("puts out nothing for a farm whose plants drop nothing", () => {
    const current = getDataConfig();
    setDataConfig({ ...current, drops: { ...current.drops, structures: {} } });
    const { world } = holding([harvest], IDLE_PROCESS, "farm");

    run(world, outputSystem);

    expect(dropInventory).not.toHaveBeenCalled();
  });

  it("keeps what it doesn't make", () => {
    const { world } = holding([raw]);

    run(world, outputSystem);

    expect(dropInventory).not.toHaveBeenCalled();
  });

  it.each(["queued", "crafting"] as const)(
    "keeps what its recipe takes in while %s",
    type => {
      const { world } = holding(
        [part, product],
        type === "queued"
          ? { type, recipe: second }
          : { type, recipe: second, progress: 0 }
      );

      run(world, outputSystem);

      expect(fed()).toEqual([product]);
    }
  );

  it("keeps everything in a building which processes nothing", () => {
    const { world } = holding([part], IDLE_PROCESS, idle);

    run(world, outputSystem);

    expect(dropInventory).not.toHaveBeenCalled();
  });

  it("waits while an item lies there", () => {
    const { world } = holding([part]);
    world.entities.spawn({
      type: "item",
      position: portOut,
      bounds: TILE_BOUNDS,
    });

    run(world, outputSystem);

    expect(dropInventory).not.toHaveBeenCalled();
  });

  it("doesn't wait for anything else standing there", () => {
    const { world } = holding([part]);
    world.entities.spawn({
      type: "player",
      position: portOut,
      bounds: TILE_BOUNDS,
    });

    run(world, outputSystem);

    expect(dropInventory).toHaveBeenCalledOnce();
  });

  it("holds everything without an output port", () => {
    vi.mocked(portsOfEntity).mockReturnValue([]);
    const { world } = holding([part]);

    run(world, outputSystem);

    expect(dropInventory).not.toHaveBeenCalled();
  });
});

describe("portSystem", () => {
  const { portRuns } = conveyor;
  const recipeInputs = getRecipe(recipe).inputs;
  const [needed = raise(new Error("The recipe takes nothing"))] = recipeInputs;

  // A building with the recipe queued, and ports in and out of it.
  const building = (held: Inventory = { items: {} }) => {
    const world = new World();
    vi.mocked(portsOfEntity).mockReturnValue(ports);
    const id = world.entities.spawn({
      process: { type: "queued", recipe },
      inventory: held,
    });
    return { world, id };
  };

  // Puts `count` of the item at `at`, as a belt would leave it.
  const leaveAt = (world: World, at: Pos, type: ItemType, count: number) =>
    world.entities.spawn({
      position: at,
      bounds: TILE_BOUNDS,
      conveyable: true,
      inventory: { items: { [type]: { count } } },
    });

  const countIn = (world: World, id: EntityId) =>
    world.entities.optGet(id, "inventory")?.items[needed.type]?.count;

  it("takes a recipe's input at the port in, up to the runs it takes in advance", () => {
    const { world, id } = building();
    const brought = leaveAt(
      world,
      portIn,
      needed.type,
      needed.count * (portRuns + 2)
    );

    run(world, portSystem);

    expect(countIn(world, id)).toBe(needed.count * portRuns);
    // What doesn't fit waits at the port.
    expect(countIn(world, brought)).toBe(needed.count * 2);
  });

  it("takes only what it lacks of those runs", () => {
    const { world, id } = building({
      items: { [needed.type]: { count: needed.count * portRuns - 1 } },
    });
    leaveAt(world, portIn, needed.type, needed.count);

    run(world, portSystem);

    expect(countIn(world, id)).toBe(needed.count * portRuns);
  });

  it("takes in all of what fits, leaving nothing behind", () => {
    const { world, id } = building();
    const brought = leaveAt(world, portIn, needed.type, needed.count);

    run(world, portSystem);

    expect(countIn(world, id)).toBe(needed.count);
    expect(world.entities.optGet(brought, "inventory")).toBeUndefined();
  });

  it("leaves what the recipe doesn't take at the port", () => {
    const { world, id } = building();
    const wanted = new Set(recipeInputs.map(({ type }) => type));
    const other =
      itemTypes.find(type => !wanted.has(type)) ??
      raise(new Error("Every item is needed"));
    const brought = leaveAt(world, portIn, other, 1);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
    expect(world.entities.get(brought, "inventory").items[other]?.count).toBe(
      1
    );
  });

  it("leaves items which aren't at the port in", () => {
    const { world, id } = building();
    leaveAt(world, portOut, needed.type, needed.count);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });

  it("leaves what isn't carried by a belt", () => {
    const { world, id } = building();
    const resting = leaveAt(world, portIn, needed.type, needed.count);
    world.entities.delete(resting, "conveyable");

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });

  it("leaves a structure at the port", () => {
    const { world, id } = building();
    const type =
      structureTypes.find(
        (tpe): tpe is Exclude<StructureType, "conveyor"> => tpe !== "conveyor"
      ) ?? raise(new Error("Only conveyors are structures"));
    world.structures.addStructureAt(portIn, { type });

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });

  it.each([
    ["idle", IDLE_PROCESS],
    [
      "dismantling",
      { type: "dismantling", progress: 0, previous: { type: "idle" } },
    ],
  ] as const)("takes nothing in while %s", (_name, process) => {
    const { world, id } = building();
    world.entities.add(id, "process", process);
    leaveAt(world, portIn, needed.type, needed.count);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });

  it("takes in at every port in", () => {
    const { world, id } = building();
    const otherIn = vector.add(portIn, [0, 5]);
    vi.mocked(portsOfEntity).mockReturnValue([
      ...ports,
      { kind: "input", side: "left", inside: otherIn },
    ]);
    leaveAt(world, portIn, needed.type, needed.count);
    leaveAt(world, otherIn, needed.type, needed.count);

    run(world, portSystem);

    expect(countIn(world, id)).toBe(needed.count * 2);
  });

  it("takes nothing in with no ports", () => {
    const { world, id } = building();
    vi.mocked(portsOfEntity).mockReturnValue([]);
    leaveAt(world, portIn, needed.type, needed.count);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });
});
