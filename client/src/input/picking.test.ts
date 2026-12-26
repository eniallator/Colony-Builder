import {
  buildingTypes,
  conduitTypes,
  createPile,
  createRobot,
  createSite,
  defaultWorldConfig,
  regionPosToId,
  setWorldConfig,
  tiles,
  tileToId,
  turnedFacing,
  unsafeBounds,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  type PlacedKind,
  type Pos,
  type RunFacings,
} from "@colony-builder/shared";
import { raise, tuple } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultClientConfig, placedName } from "../config/index.ts";
import type { ClickableTarget, PointerDetails } from "./clickable.ts";
import { snappedRunEnd } from "./conduit-snap.ts";
import {
  describePicking,
  gatherableAt,
  pickedTask,
  placingSpot,
  runFacingsAt,
  turnedChoice,
  type PickedTask,
} from "./picking.ts";

// What a run snaps to is not under test here, only that it is asked for.
vi.mock("./conduit-snap.ts", () => ({ snappedRunEnd: vi.fn() }));

const { placeables } = defaultWorldConfig.placing;
const { localisation } = defaultClientConfig;

// One which goes anywhere.
const anywhere =
  Object.values(placeables).find(
    found => found.rules.length === 0 && found.kind.type !== "pile"
  )?.kind ?? raise(new Error("Nothing can be placed anywhere"));
// What goes down as a pile, which is kept out of some tiles.
const pile =
  Object.values(placeables).find(found => found.kind.type === "pile")?.kind ??
  raise(new Error("Nothing places a pile"));
// A conduit, which is laid in a run between two spots.
const [conduit] = conduitTypes;
const conduitKind: PlacedKind = { domain: "structure", type: conduit };
// Where each end of a run snaps to, when a test wants it to.
const snappedStart: Pos = [2.5, 6.5];
const snappedEnd: Pos = [6.5, 6.5];
const self = unsafeEntityId(1);
const other = unsafeEntityId(2);
const worldPos: Pos = [5.5, 6.5];
// The tiles which can be gathered from, and what each is titled.
const deposits = typedKeys(defaultWorldConfig.drops.tiles).map(tile =>
  tuple(tile, localisation.tiles[tile])
);
const [deposit = raise(new Error("No tile can be gathered from"))] =
  deposits.map(([tile]) => tile);

// as-never-needed: it has to be outside `PickedTask`, so no typed value fits.
const unknownTask = { type: "unknown" } as never;

const worldOf = (tile: (typeof tiles)[number]) => {
  const world = new World();
  world.terrain.add(
    regionPosToId(unsafeRegionPos([0, 0])),
    Array.from({ length: defaultWorldConfig.world.regionSideLength ** 2 }, () =>
      tileToId(tile)
    )
  );
  return world;
};
const at = (
  target: ClickableTarget | null = null,
  position: Pos | null = worldPos
): PointerDetails => ({ target, worldPos: position, clicked: true });
const robot = (id = other): ClickableTarget => ({
  domain: "entity",
  type: "robot",
  id,
});
const picked = (
  task: PickedTask,
  details: PointerDetails,
  world = new World()
) => pickedTask({ ...task, entityId: self }, details, world);

beforeEach(() => {
  vi.mocked(snappedRunEnd)
    .mockReset()
    .mockImplementation((_world, _type, _point, end) =>
      end === "start" ? snappedStart : snappedEnd
    );
});

afterEach(() => {
  setWorldConfig(defaultWorldConfig);
});

// Has no structure give anything.
const withoutStructureDrops = () => {
  setWorldConfig({
    ...defaultWorldConfig,
    drops: { ...defaultWorldConfig.drops, structures: {} },
  });
};

describe("gatherableAt", () => {
  it.each(deposits)("gathers from %s", (tile, title) => {
    expect(gatherableAt(at(), worldOf(tile))).toEqual({
      title,
      task: {
        type: "gather",
        target: { domain: "tile", pos: vector.floor(worldPos) },
      },
    });
  });

  it("gathers nothing from other terrain", () => {
    const barren =
      tiles.find(tile => deposits.every(([gathered]) => gathered !== tile)) ??
      raise(new Error("Every tile can be gathered from"));

    expect(gatherableAt(at(), worldOf(barren))).toBeNull();
    expect(gatherableAt(at(), new World())).toBeNull();
    expect(gatherableAt(at(null, null), worldOf(deposit))).toBeNull();
  });

  it.each(tuple("robot", "pile"))("gathers a %s", type => {
    const target = { domain: "entity", type, id: other } as const;

    expect(gatherableAt(at(target), new World())).toEqual({
      title: localisation.entities[type],
      task: { type: "gather", target: { domain: "entity", id: other } },
    });
  });

  it("gathers no other entity", () => {
    const target = { domain: "entity", type: "player", id: other } as const;

    expect(gatherableAt(at(target), worldOf(deposit))).toBeNull();
  });

  // A building over the pointer's tile, with an input on that tile.
  const withPort = () => {
    const world = new World();
    const id = world.entities.spawn({
      position: vector.add(vector.floor(worldPos), 1),
      bounds: unsafeBounds([2, 2]),
      ports: { inputs: [{ tile: [0, 0], side: "left" }] },
    });
    world.indexEntities();
    const task = {
      type: "gather",
      target: { domain: "port", id, spot: { tile: [0, 0], side: "left" } },
    };
    return { world, id, task };
  };
  const [building] = buildingTypes;

  it.each([null, building])("gathers a port under %s", type => {
    const { world, id, task } = withPort();
    const target = type && ({ domain: "entity", type, id } as const);

    expect(gatherableAt(at(target), world)).toEqual({
      title: placedName({ domain: "port", type: "input" }),
      task,
    });
  });

  it("gathers what stands on a port before the port", () => {
    const { world } = withPort();

    expect(gatherableAt(at(robot()), world)?.task.target).toEqual({
      domain: "entity",
      id: other,
    });
  });

  it("gathers no port which gives nothing", () => {
    const { world } = withPort();
    setWorldConfig({
      ...defaultWorldConfig,
      drops: { ...defaultWorldConfig.drops, ports: {} },
    });

    expect(gatherableAt(at(), world)).toBeNull();
  });

  it("gathers a structure", () => {
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    const target = {
      domain: "structure",
      type: "tree",
      regionId,
      subTileId,
    } as const;

    expect(gatherableAt(at(target), new World())).toEqual({
      title: localisation.structures[target.type],
      task: {
        type: "gather",
        target: { domain: "structure", regionId, subTileId },
      },
    });
  });

  it("gathers no structure which drops nothing", () => {
    withoutStructureDrops();
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    const target = {
      domain: "structure",
      type: "tree",
      regionId,
      subTileId,
    } as const;

    expect(gatherableAt(at(target), new World())).toBeNull();
  });

  describe.each(conduitTypes)("a %s under the pointer", type => {
    // One of a single tile, with the tile it is on.
    const withConduit = (world = new World()) => {
      world.structures.addStructureAt(worldPos, {
        type,
        data: {
          facing: "right",
          length: defaultWorldConfig.world.subTileSideLength,
        },
      });
      return world;
    };

    it("is gathered, though it isn't the target", () => {
      const [regionId, subTileId] = worldPosToRegionIds(worldPos);

      expect(gatherableAt(at(), withConduit())).toEqual({
        title: localisation.structures[type],
        task: {
          type: "gather",
          target: { domain: "structure", regionId, subTileId },
        },
      });
    });

    it("is gathered in place of the tile under it", () => {
      expect(
        gatherableAt(at(), withConduit(worldOf(deposit)))?.task
      ).toMatchObject({ target: { domain: "structure" } });
    });

    it("is not gathered where it drops nothing", () => {
      withoutStructureDrops();

      expect(gatherableAt(at(), withConduit())).toBeNull();
    });

    it("is not gathered from beside it", () => {
      expect(gatherableAt(at(null, [9.5, 6.5]), withConduit())).toBeNull();
    });
  });

  it("throws on a target it does not know", () => {
    // as-never-needed: it has to be outside `ClickableTarget`.
    const unknownTarget = { domain: "unknown" } as never;

    expect(() => gatherableAt(at(unknownTarget), new World())).toThrow(
      "Value not exhausted"
    );
  });
});

describe("pickedTask", () => {
  it("gathers what is picked", () => {
    expect(picked({ type: "gather" }, at(robot()))).toEqual(
      gatherableAt(at(robot()), new World())?.task
    );
    expect(picked({ type: "gather" }, at())).toBeNull();
  });

  it("does not have anything gather itself", () => {
    expect(picked({ type: "gather" }, at(robot(self)))).toBeNull();
  });

  it("drops the inventory on the tile picked", () => {
    expect(picked({ type: "dropInventory" }, at())).toEqual({
      type: "dropInventory",
      target: vector.floor(worldPos),
    });
    expect(picked({ type: "dropInventory" }, at(null, null))).toBeNull();
  });

  it("places the kind on the spot picked", () => {
    expect(
      picked({ type: "place", kind: anywhere }, at(), worldOf(deposit))
    ).toEqual({
      type: "place",
      kind: anywhere,
      target: worldPos,
    });
    expect(
      picked({ type: "place", kind: anywhere }, at(null, null))
    ).toBeNull();
  });

  it("places nothing where it is not allowed", () => {
    expect(
      picked({ type: "place", kind: pile }, at(), worldOf("water"))
    ).toBeNull();
  });

  describe("placing a building", () => {
    const [building] = buildingTypes;
    const kind: PlacedKind = { domain: "entity", type: building };
    const ground =
      tiles.find(tile => tile !== "water") ??
      raise(new Error("Every tile is water"));

    it("places it on the spot picked", () => {
      expect(picked({ type: "place", kind }, at(), worldOf(ground))).toEqual({
        type: "place",
        kind,
        target: worldPos,
      });
    });

    it("places nothing where it is not allowed", () => {
      expect(
        picked({ type: "place", kind }, at(), worldOf("water"))
      ).toBeNull();
    });

    it("places nothing before the pointer is on the world", () => {
      expect(
        picked({ type: "place", kind }, at(null, null), worldOf(ground))
      ).toBeNull();
    });
  });

  describe("placing a port", () => {
    const [building] = buildingTypes;
    const kind: PlacedKind = { domain: "port", type: "input" };

    // A world with a building under `worldPos`.
    const withBuilding = () => {
      const world = new World();
      world.entities.spawn({
        type: building,
        position: [5, 6],
        bounds: defaultWorldConfig.entities.bounds[building],
      });
      world.indexEntities();
      return world;
    };

    it("places it on the spot picked, in one pick", () => {
      expect(picked({ type: "place", kind }, at(), withBuilding())).toEqual({
        type: "place",
        kind,
        target: worldPos,
      });
    });

    it("places nothing where no building stands", () => {
      expect(picked({ type: "place", kind }, at(), new World())).toBeNull();
    });
  });

  describe("placing a run of a conduit", () => {
    const ground =
      tiles.find(tile => tile !== "water") ??
      raise(new Error("Every tile is water"));

    it("only sets where it starts, with the first pick", () => {
      expect(
        picked({ type: "place", kind: conduitKind }, at(), worldOf(ground))
      ).toBeNull();
    });

    it("runs from where it started to where the end snaps to", () => {
      expect(
        picked(
          { type: "place", kind: conduitKind, start: snappedStart },
          at(),
          worldOf(ground)
        )
      ).toEqual({
        type: "place",
        kind: conduitKind,
        target: snappedStart,
        end: snappedEnd,
        facings: { from: "right", to: "right" },
      });
    });

    it("places nothing where a tile of it is not allowed", () => {
      expect(
        picked(
          { type: "place", kind: conduitKind, start: snappedStart },
          at(),
          worldOf("water")
        )
      ).toBeNull();
    });
  });

  it("works what is picked if it can process", () => {
    const world = new World();
    const processor = createPile(world, worldPos);
    const target: ClickableTarget = {
      domain: "entity",
      type: "pile",
      id: processor,
    };

    expect(picked({ type: "workProcess" }, at(target), world)).toEqual({
      type: "workProcess",
      processor,
    });
  });

  it("does not have a robot work a pile", () => {
    const world = new World();
    const processor = createPile(world, worldPos);
    const robotId = createRobot(world);
    const target: ClickableTarget = {
      domain: "entity",
      type: "pile",
      id: processor,
    };

    expect(
      pickedTask({ type: "workProcess", entityId: robotId }, at(target), world)
    ).toBeNull();
  });

  it("does not work a site which needs materials", () => {
    const world = new World();
    const id = createSite(
      world,
      worldPos,
      { type: "carpenter" },
      { items: {} }
    );
    const target: ClickableTarget = { domain: "entity", type: "site", id };

    expect(picked({ type: "workProcess" }, at(target), world)).toBeNull();
  });

  it("works nothing which can't process", () => {
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    const structure: ClickableTarget = {
      domain: "structure",
      type: "tree",
      regionId,
      subTileId,
    };

    expect(picked({ type: "workProcess" }, at(robot()))).toBeNull();
    expect(picked({ type: "workProcess" }, at(structure))).toBeNull();
    expect(picked({ type: "workProcess" }, at())).toBeNull();
  });

  it("throws on a task it does not know", () => {
    expect(() => picked(unknownTask, at())).toThrow("Value not exhausted");
  });
});

describe("placingSpot", () => {
  const world = new World();

  it("is the spot pointed at, for what has no run", () => {
    expect(
      placingSpot(
        { type: "place", kind: anywhere, entityId: self },
        worldPos,
        world
      )
    ).toEqual({ target: worldPos, end: undefined });
    expect(snappedRunEnd).not.toHaveBeenCalled();
  });

  it("starts a run where the pointer snaps to as a start", () => {
    expect(
      placingSpot(
        { type: "place", kind: conduitKind, entityId: self },
        worldPos,
        world
      )
    ).toEqual({ target: snappedStart, end: undefined });
    expect(snappedRunEnd).toHaveBeenCalledExactlyOnceWith(
      world,
      conduit,
      worldPos,
      "start"
    );
  });

  it("ends a run, once started, where the pointer snaps to as an end", () => {
    const start: Pos = [1.5, 1.5];

    expect(
      placingSpot(
        { type: "place", kind: conduitKind, start, entityId: self },
        worldPos,
        world
      )
    ).toEqual({ target: start, end: snappedEnd });
    expect(snappedRunEnd).toHaveBeenCalledExactlyOnceWith(
      world,
      conduit,
      worldPos,
      "end"
    );
  });
});

// A run being picked, with what has been turned.
const running = (chosen?: Partial<RunFacings>) =>
  ({
    type: "place",
    kind: conduitKind,
    entityId: self,
    ...(chosen != null && { chosen }),
  }) as const;

describe("runFacingsAt", () => {
  const spot = { target: snappedStart, end: snappedEnd };

  it("is nothing for what has no run", () => {
    expect(
      runFacingsAt(
        { type: "place", kind: anywhere, entityId: self },
        spot,
        new World()
      )
    ).toBeUndefined();
  });

  it("is the most natural way with nothing turned", () => {
    expect(runFacingsAt(running(), spot, new World())).toEqual({
      from: "right",
      to: "right",
    });
  });

  it("keeps what was turned where it can", () => {
    const below = { target: snappedStart, end: [6.5, 9.5] as const };

    expect(runFacingsAt(running({ from: "down" }), below, new World())).toEqual(
      {
        from: "down",
        to: "right",
      }
    );
  });
});

describe("turnedChoice", () => {
  it("turns the start until the run is started", () => {
    const spot = { target: snappedStart, end: undefined };

    expect(turnedChoice(running(), spot, new World())).toEqual({
      from: "down",
    });
    expect(turnedChoice(running({ from: "down" }), spot, new World())).toEqual({
      from: "left",
    });
  });

  it("turns the end after, only to what leaves a route", () => {
    const spot = { target: snappedStart, end: snappedEnd };

    // Level with the start, the end may carry on or turn aside, never back.
    expect(turnedChoice(running({ from: "right" }), spot, new World())).toEqual(
      { from: "right", to: "down" }
    );
    expect(
      turnedChoice(running({ from: "right", to: "down" }), spot, new World())
    ).toEqual({ from: "right", to: "up" });
  });

  it("turns nothing for what has no run", () => {
    const chosen = {};
    const spot = { target: snappedStart, end: undefined };

    expect(
      turnedChoice(
        { type: "place", kind: anywhere, entityId: self, chosen },
        spot,
        new World()
      )
    ).toBe(chosen);
  });

  it("chooses nothing new where there is no route", () => {
    const spot = { target: snappedStart, end: [0.5, 6.5] as const };
    const world = new World();
    world.structures.addStructureAt([1.5, 6.5], {
      type: conduit,
      data: {
        facing: "right",
        length: defaultWorldConfig.world.subTileSideLength,
      },
    });
    const chosen = {};

    expect(turnedChoice(running(chosen), spot, world)).toBe(chosen);
  });
});

describe("a pump", () => {
  const pumpKind: PlacedKind = { domain: "pump", type: "pump" };
  const spot = { target: snappedStart, end: undefined };
  const pumping = (chosen?: Partial<RunFacings>) =>
    ({
      type: "place",
      kind: pumpKind,
      entityId: self,
      ...(chosen != null && { chosen }),
    }) as const;

  // A world with a pipe carrying on rightwards from the tile pointed at.
  const piped = () => {
    const world = new World();
    world.structures.addStructureAt(vector.add(snappedStart, [1, 0]), {
      type: "pipe",
      data: {
        facing: "right",
        length: defaultWorldConfig.world.subTileSideLength,
      },
    });
    return world;
  };

  it("is placed where the pointer is", () => {
    expect(placingSpot(pumping(), worldPos, new World())).toEqual({
      target: worldPos,
      end: undefined,
    });
  });

  it("faces up with nothing beside it", () => {
    expect(runFacingsAt(pumping(), spot, new World())).toEqual({
      from: "up",
      to: "up",
    });
  });

  it("faces what a pipe there would join, unless turned", () => {
    expect(runFacingsAt(pumping(), spot, piped())).toEqual({
      from: "right",
      to: "right",
    });
    expect(runFacingsAt(pumping({ from: "down" }), spot, piped())).toEqual({
      from: "down",
      to: "down",
    });
  });

  it("turns on from the way it faces", () => {
    expect(turnedChoice(pumping(), spot, piped())).toEqual({
      from: turnedFacing("right", 1),
    });
  });

  it("says it can be turned", () => {
    expect(describePicking(pumping())).toBe(
      `Placing ${localisation.structures.pump}: R to turn`
    );
  });
});

describe("describePicking", () => {
  it.each([
    [{ type: "gather" }, "Picking what to gather"],
    [{ type: "dropInventory" }, "Picking where to drop"],
    [{ type: "place", kind: anywhere }, `Placing ${placedName(anywhere)}`],
    [{ type: "place", kind: pile }, `Placing ${localisation.entities.pile}`],
    [
      { type: "place", kind: conduitKind },
      `Placing ${localisation.structures[conduit]}: click where it starts, R to turn`,
    ],
    [
      { type: "place", kind: conduitKind, start: snappedStart },
      `Placing ${localisation.structures[conduit]}: click where it ends, R to turn`,
    ],
    [{ type: "workProcess" }, "Picking what to work"],
  ] as const)("says what is being picked for %o", (task, text) => {
    expect(describePicking(task)).toBe(text);
  });

  it("throws on a task it does not know", () => {
    expect(() => describePicking(unknownTask)).toThrow("Value not exhausted");
  });
});
