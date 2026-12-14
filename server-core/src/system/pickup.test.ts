import {
  createItem,
  createPlayer,
  defaultDataConfig,
  IDLE_PROCESS,
  itemTypes,
  portsOfEntity,
  World,
  type Item,
  type Pos,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { pickupSystem } from "./pickup.ts";
import type { ServerSystemContext } from "./types.ts";

const runPickup = (world: World) => {
  world.indexEntities();
  const ctx: ServerSystemContext = {
    world,
    time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
    players: new Map(),
    lastPositions: new Map(),
  };
  pickupSystem(ctx);
};

describe("pickupSystem", () => {
  const newPlayerInventory = (() => {
    const world = new World();
    return world.entities.get(createPlayer(world), "inventory");
  })();
  // New players don't start with it, so all they hold is what a test gives them.
  const itemType =
    itemTypes.find(tpe => newPlayerInventory.items[tpe] == null) ??
    raise(new Error("New players hold every item"));
  const here: Pos = [5, 5];
  const itemOf = (count: number): Item => ({ type: itemType, count });
  const contentsOf = (count: number): { count: number } => ({ count });

  it("moves nearby items into the player's inventory and despawns them", () => {
    const world = new World();
    const player = createPlayer(world, here);
    const dropped = itemOf(1);
    const item = createItem(world, dropped, here);

    runPickup(world);

    expect(world.entities.get(player, "inventory").items[itemType]).toEqual(
      contentsOf(dropped.count)
    );
    expect(world.entities.optGet(item, "position")).toBeUndefined();
  });

  it("stacks onto items the player already holds", () => {
    const [held, dropped] = [1, 2];
    const world = new World();
    const player = createPlayer(world, here);
    world.entities.get(player, "inventory").items[itemType] = contentsOf(held);
    createItem(world, itemOf(dropped), here);

    runPickup(world);

    expect(world.entities.get(player, "inventory").items[itemType]).toEqual(
      contentsOf(held + dropped)
    );
  });

  it("leaves items outside the pickup radius", () => {
    const world = new World();
    const player = createPlayer(world, here);
    const startingInventory = structuredClone(
      world.entities.get(player, "inventory")
    );
    const item = createItem(
      world,
      itemOf(1),
      vector.add(here, [
        Math.sqrt(defaultDataConfig.items.pickupSqrRadius) + 0.5,
        0,
      ])
    );

    runPickup(world);

    expect(world.entities.get(player, "inventory")).toEqual(startingInventory);
    expect(world.entities.optGet(item, "position")).toBeDefined();
  });

  describe("of a dropped item", () => {
    const away: Pos = [
      Math.sqrt(defaultDataConfig.items.pickupSqrRadius) + 0.5,
      0,
    ];

    /** A player standing on an item they dropped. */
    const dropper = () => {
      const world = new World();
      const player = createPlayer(world, here);
      const item = createItem(world, itemOf(1), here, player);
      const standAt = (position: Pos) => {
        world.entities.add(player, "position", position);
        runPickup(world);
      };
      const held = (id = player) =>
        world.entities.get(id, "inventory").items[itemType];
      return { world, player, item, standAt, held };
    };

    it("leaves it be while whoever dropped it stays by it", () => {
      const { world, player, item, held } = dropper();

      runPickup(world);

      expect(held()).toBeUndefined();
      expect(world.entities.get(item, "pickupDenied")).toBe(player);
    });

    it("is picked up once they've left it and come back", () => {
      const { world, item, standAt, held } = dropper();

      standAt(vector.add(here, away));

      expect(world.entities.optGet(item, "pickupDenied")).toBeUndefined();
      expect(held()).toBeUndefined();

      standAt(here);

      expect(held()).toEqual(contentsOf(1));
      expect(world.entities.optGet(item, "position")).toBeUndefined();
    });

    it("can be picked up by another player straight away", () => {
      const { world, held } = dropper();
      const other = createPlayer(world, here);

      runPickup(world);

      expect(held(other)).toEqual(contentsOf(1));
      expect(held()).toBeUndefined();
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
    const heldCount = 1;
    const holder = createItem(world, itemOf(heldCount), [0, 0]);
    const other = createItem(world, itemOf(2), [0, 0]);

    runPickup(world);

    expect(world.entities.get(holder, "inventory").items[itemType]).toEqual(
      contentsOf(heldCount)
    );
    expect(world.entities.optGet(other, "position")).toBeDefined();
  });

  it("marks the player dirty when it picks something up", () => {
    const world = new World();
    const player = createPlayer(world, here);
    createItem(world, itemOf(1), here);
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(world.entities.flushDirtyEntities()).toContain(player);
  });

  it("leaves what the player has no room for where it lies", () => {
    const world = new World();
    const player = createPlayer(world, here);
    world.entities.add(player, "inventory", { items: {}, types: [] });
    const item = createItem(world, itemOf(1), here);
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(world.entities.get(item, "inventory").items[itemType]).toEqual(
      contentsOf(1)
    );
    expect(world.entities.flushDirtyEntities()).toEqual([]);
  });

  it("takes what the player has room for, leaving the rest where it lies", () => {
    const world = new World();
    const player = createPlayer(world, here);
    world.entities.add(player, "inventory", {
      items: {},
      types: [itemType],
      max: new Map([[itemType, 1]]),
    });
    const item = createItem(world, itemOf(3), here);

    runPickup(world);

    expect(world.entities.get(player, "inventory").items[itemType]).toEqual(
      contentsOf(1)
    );
    expect(world.entities.get(item, "inventory").items[itemType]).toEqual(
      contentsOf(2)
    );
  });

  it("leaves the player clean when nothing is in reach", () => {
    const world = new World();
    createPlayer(world, here);
    createItem(
      world,
      itemOf(1),
      vector.add(here, [
        Math.sqrt(defaultDataConfig.items.pickupSqrRadius) + 0.5,
        0,
      ])
    );
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(world.entities.flushDirtyEntities()).toEqual([]);
  });

  describe("of what a belt carries", () => {
    const belt = (world: World, at: Pos) => {
      world.structures.addStructureAt(at, {
        type: "conveyor",
        data: {
          facing: "right",
          length: defaultDataConfig.world.subTileSideLength,
        },
      });
    };

    it("leaves what lies on a belt", () => {
      const world = new World();
      const player = createPlayer(world, here);
      belt(world, pipe(here, vector.floor, vector.add(0.5)));
      const item = createItem(world, itemOf(1), here);

      runPickup(world);

      expect(
        world.entities.get(player, "inventory").items[itemType]
      ).toBeUndefined();
      expect(world.entities.optGet(item, "position")).toBeDefined();
    });

    it.each(["input", "output"] as const)(
      "leaves what lies at a building's %s port",
      port => {
        const world = new World();
        const building = world.entities.spawn({
          type: "carpenter",
          position: here,
          bounds: defaultDataConfig.entities.bounds.carpenter,
          facing: "right",
          process: IDLE_PROCESS,
        });
        const at = portsOfEntity(world, building)?.[port] ?? [0, 0];
        const player = createPlayer(world, at);
        const item = createItem(world, itemOf(1), at);

        runPickup(world);

        expect(
          world.entities.get(player, "inventory").items[itemType]
        ).toBeUndefined();
        expect(world.entities.optGet(item, "position")).toBeDefined();
      }
    );
  });
});
