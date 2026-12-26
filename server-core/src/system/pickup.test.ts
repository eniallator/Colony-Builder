import {
  getWorldConfig,
  itemTypes,
  portsAt,
  TILE_BOUNDS,
  unsafeEntityId,
  World,
  type EntityId,
  type Item,
  type Pos,
} from "@colony-builder/shared";
import { taskListOf, timeStep } from "@colony-builder/shared/testing";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickupSystem } from "./pickup.ts";

// Which ports a spot is at is not under test here.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  portsAt: vi.fn(),
}));

const { items, world: worldConfig } = getWorldConfig();
const [itemType] = itemTypes;
const here: Pos = [5, 5];
// Just out of reach of `here`.
const away: Pos = [Math.sqrt(items.pickupSqrRadius) + 0.5, 0];

beforeEach(() => {
  vi.mocked(portsAt).mockReset().mockReturnValue([]);
});

const runPickup = (world: World) => {
  world.indexEntities();
  pickupSystem({
    world,
    time: timeStep(0),
    players: new Map(),
    lastPositions: new Map(),
  });
};

const itemOf = (count: number): Item => ({ type: itemType, count });
const contentsOf = (count: number): { count: number } => ({ count });

const spawnPlayer = (world: World, at: Pos = here) =>
  world.entities.spawn({
    type: "player",
    position: at,
    bounds: TILE_BOUNDS,
    inventory: { items: {} },
    taskList: taskListOf([], "once"),
  });

// Something lying on the ground, which `droppedBy` can't pick up yet.
const spawnPickup = (
  world: World,
  { count }: Item,
  at: Pos = here,
  droppedBy?: EntityId
) =>
  world.entities.spawn({
    position: at,
    bounds: TILE_BOUNDS,
    canPickup: true,
    inventory: { items: { [itemType]: contentsOf(count) } },
    ...(droppedBy != null && { pickupDenied: droppedBy }),
  });

const heldBy = (world: World, id: EntityId) =>
  world.entities.get(id, "inventory").items[itemType];

describe("pickupSystem", () => {
  it("moves nearby items into the player's inventory and despawns them", () => {
    const world = new World();
    const player = spawnPlayer(world);
    const dropped = itemOf(1);
    const item = spawnPickup(world, dropped);

    runPickup(world);

    expect(heldBy(world, player)).toEqual(contentsOf(dropped.count));
    expect(world.entities.optGet(item, "position")).toBeUndefined();
  });

  it("stacks onto items the player already holds", () => {
    const [held, dropped] = [1, 2];
    const world = new World();
    const player = spawnPlayer(world);
    world.entities.get(player, "inventory").items[itemType] = contentsOf(held);
    spawnPickup(world, itemOf(dropped));

    runPickup(world);

    expect(heldBy(world, player)).toEqual(contentsOf(held + dropped));
  });

  it("leaves items outside the pickup radius", () => {
    const world = new World();
    const player = spawnPlayer(world);
    const item = spawnPickup(world, itemOf(1), vector.add(here, away));

    runPickup(world);

    expect(heldBy(world, player)).toBeUndefined();
    expect(world.entities.optGet(item, "position")).toBeDefined();
  });

  describe("of a dropped item", () => {
    // A player standing on an item they dropped.
    const dropper = () => {
      const world = new World();
      const player = spawnPlayer(world);
      const item = spawnPickup(world, itemOf(1), here, player);
      const standAt = (position: Pos) => {
        world.entities.add(player, "position", position);
        runPickup(world);
      };
      return { world, player, item, standAt };
    };

    it("leaves it be while whoever dropped it stays by it", () => {
      const { world, player, item } = dropper();

      runPickup(world);

      expect(heldBy(world, player)).toBeUndefined();
      expect(world.entities.get(item, "pickupDenied")).toBe(player);
    });

    it("is picked up once they've left it and come back", () => {
      const { world, player, item, standAt } = dropper();

      standAt(vector.add(here, away));

      expect(world.entities.optGet(item, "pickupDenied")).toBeUndefined();
      expect(heldBy(world, player)).toBeUndefined();

      standAt(here);

      expect(heldBy(world, player)).toEqual(contentsOf(1));
      expect(world.entities.optGet(item, "position")).toBeUndefined();
    });

    it("can be picked up by another player straight away", () => {
      const { world, player } = dropper();
      const other = spawnPlayer(world);

      runPickup(world);

      expect(heldBy(world, other)).toEqual(contentsOf(1));
      expect(heldBy(world, player)).toBeUndefined();
    });

    it("is released once whoever dropped it has gone", () => {
      const { world, player, item } = dropper();
      world.entities.despawn(player);

      runPickup(world);

      expect(world.entities.optGet(item, "pickupDenied")).toBeUndefined();
    });
  });

  it("ignores non-player entities with an inventory", () => {
    const world = new World();
    const holder = world.entities.spawn({
      type: "robot",
      position: here,
      bounds: TILE_BOUNDS,
      inventory: { items: {} },
      taskList: taskListOf(),
    });
    const item = spawnPickup(world, itemOf(2));

    runPickup(world);

    expect(heldBy(world, holder)).toBeUndefined();
    expect(world.entities.optGet(item, "position")).toBeDefined();
  });

  it("marks the player dirty when it picks something up", () => {
    const world = new World();
    const player = spawnPlayer(world);
    spawnPickup(world, itemOf(1));
    world.indexEntities();
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(world.entities.flushDirtyEntities().keys()).toContain(player);
  });

  it("leaves what the player has no room for where it lies", () => {
    const world = new World();
    const player = spawnPlayer(world);
    world.entities.add(player, "inventory", { items: {}, types: [] });
    const item = spawnPickup(world, itemOf(1));
    world.indexEntities();
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(heldBy(world, item)).toEqual(contentsOf(1));
    expect(world.entities.flushDirtyEntities().size).toBe(0);
  });

  it("takes what the player has room for, leaving the rest where it lies", () => {
    const world = new World();
    const player = spawnPlayer(world);
    world.entities.add(player, "inventory", {
      items: {},
      types: [itemType],
      limits: { type: "perItem", maxPerItem: new Map([[itemType, 1]]) },
    });
    const item = spawnPickup(world, itemOf(3));

    runPickup(world);

    expect(heldBy(world, player)).toEqual(contentsOf(1));
    expect(heldBy(world, item)).toEqual(contentsOf(2));
  });

  it("leaves the player clean when nothing is in reach", () => {
    const world = new World();
    spawnPlayer(world);
    spawnPickup(world, itemOf(1), vector.add(here, away));
    world.indexEntities();
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(world.entities.flushDirtyEntities().size).toBe(0);
  });

  describe("of what a belt carries", () => {
    it("leaves what lies on a belt", () => {
      const world = new World();
      const player = spawnPlayer(world);
      world.structures.addStructureAt(
        pipe(here, vector.floor, vector.add(0.5)),
        {
          type: "conveyor",
          data: { facing: "right", length: worldConfig.subTileSideLength },
        }
      );
      const item = spawnPickup(world, itemOf(1));

      runPickup(world);

      expect(heldBy(world, player)).toBeUndefined();
      expect(world.entities.optGet(item, "position")).toBeDefined();
    });

    const atPort = (kind: "input" | "output") => {
      vi.mocked(portsAt).mockReturnValue([
        { id: unsafeEntityId(0), port: { kind, side: "left", inside: here } },
      ]);
      const world = new World();
      const player = spawnPlayer(world);
      const item = spawnPickup(world, itemOf(1));
      runPickup(world);
      return { world, player, item };
    };

    it("leaves what lies at a building's input port", () => {
      const { world, player, item } = atPort("input");

      expect(heldBy(world, player)).toBeUndefined();
      expect(world.entities.optGet(item, "position")).toBeDefined();
    });

    it("takes what lies at an output port with no belt", () => {
      const { world, player } = atPort("output");

      expect(heldBy(world, player)).toEqual(contentsOf(1));
    });
  });
});
