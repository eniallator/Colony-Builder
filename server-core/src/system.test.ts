import {
  createItem,
  createPlayer,
  createRobot,
  createSite,
  defaultDataConfig,
  facingDirOf,
  FACINGS,
  getRecipe,
  IDLE_PROCESS,
  itemTypes,
  portsOfEntity,
  selfMovementSystem,
  World,
  type EntityId,
  type Facing,
  type Item,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import type { State } from "./state.ts";
import {
  facingSystem,
  pickupSystem,
  serverSystems,
  type ServerSystemContext,
} from "./system.ts";
import { taskSystem } from "./task/system.ts";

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

describe("serverSystems", () => {
  it("includes the movement system", () => {
    expect(serverSystems).toContain(selfMovementSystem);
  });

  it("includes the task system", () => {
    expect(serverSystems).toContain(taskSystem);
  });

  it("includes the pickup system", () => {
    expect(serverSystems).toContain(pickupSystem);
  });

  it("turns entities after everything has moved them", () => {
    expect(serverSystems.at(-1)).toBe(facingSystem);
  });
});

describe("facingSystem", () => {
  const here = Vector.create(5, 5);

  /** A world, with a way to run a tick of the system on it. */
  const setup = () => {
    const world = new World({ trackChanges: true });
    const lastPositions: State["lastPositions"] = new Map();
    const tick = () => {
      facingSystem({
        world,
        time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
        players: new Map(),
        lastPositions,
      });
      return world.entities.flushDirtyEntities();
    };
    return { world, lastPositions, tick };
  };

  /** A robot which has been seen standing at `here`. */
  const seen = () => {
    const context = setup();
    const id = createRobot(context.world, here.copy());
    context.tick();
    const moveBy = (delta: Vector<2>) => {
      const position = context.world.entities.get(id, "position");
      context.world.entities.add(id, "position", position.copy().add(delta));
      context.tick();
    };
    const facing = () => context.world.entities.get(id, "facing");
    return { ...context, id, moveBy, facing };
  };

  it.each(FACINGS)("faces %s after moving that way", dir => {
    const { moveBy, facing } = seen();

    moveBy(facingDirOf[dir]);

    expect(facing()).toBe(dir);
  });

  it("measures each move from where the entity was last", () => {
    const { moveBy, facing } = seen();
    moveBy(facingDirOf.right.copy().multiply(3));

    // Still to the right of where it started.
    moveBy(facingDirOf.left);

    expect(facing()).toBe("left");
  });

  it("keeps the facing of an entity which changed without moving", () => {
    const { world, id, moveBy, facing, tick } = seen();
    moveBy(facingDirOf.left);

    world.entities.add(id, "inventory", { items: {} });
    tick();

    expect(facing()).toBe("left");
  });

  it("does not turn an entity which isn't dirty", () => {
    const { world, id, facing, tick } = seen();
    // Moved without being marked as changed.
    world.entities.get(id, "position").add(facingDirOf.left);

    expect(tick()).toEqual([]);
    expect(facing()).toBe("down");
  });

  it("leaves an entity it has not seen before as it is", () => {
    const { world, lastPositions, tick } = setup();
    const id = createRobot(world, here.copy());

    tick();

    expect(world.entities.get(id, "facing")).toBe("down");
    expect(lastPositions.get(id)).toEqual(here);
  });

  it("remembers nothing of an entity which doesn't face any way", () => {
    const { world, lastPositions, tick } = setup();
    const id = createItem(world, { type: itemTypes[0], count: 1 }, here.copy());

    tick();

    expect(world.entities.optGet(id, "facing")).toBeUndefined();
    expect(lastPositions.size).toBe(0);
  });

  it("forgets an entity which has gone", () => {
    const { world, id, lastPositions, tick } = seen();

    world.entities.despawn(id);
    tick();

    expect(lastPositions.size).toBe(0);
  });
});

describe("pickupSystem", () => {
  const newPlayerInventory = (() => {
    const world = new World();
    return world.entities.get(createPlayer(world), "inventory");
  })();
  // New players don't start with it, so all they hold is what a test gives them.
  const itemType =
    itemTypes.find(tpe => newPlayerInventory.items[tpe] == null) ??
    raise(new Error("New players hold every item"));
  const here = Vector.create(5, 5);
  const itemOf = (count: number): Item => ({ type: itemType, count });
  const contentsOf = (count: number): { count: number } => ({ count });

  it("moves nearby items into the player's inventory and despawns them", () => {
    const world = new World();
    const player = createPlayer(world, here.copy());
    const dropped = itemOf(1);
    const item = createItem(world, dropped, here.copy());

    runPickup(world);

    expect(world.entities.get(player, "inventory").items[itemType]).toEqual(
      contentsOf(dropped.count)
    );
    expect(world.entities.optGet(item, "position")).toBeUndefined();
  });

  it("stacks onto items the player already holds", () => {
    const [held, dropped] = [1, 2];
    const world = new World();
    const player = createPlayer(world, here.copy());
    world.entities.get(player, "inventory").items[itemType] = contentsOf(held);
    createItem(world, itemOf(dropped), here.copy());

    runPickup(world);

    expect(world.entities.get(player, "inventory").items[itemType]).toEqual(
      contentsOf(held + dropped)
    );
  });

  it("leaves items outside the pickup radius", () => {
    const world = new World();
    const player = createPlayer(world, here.copy());
    const startingInventory = structuredClone(
      world.entities.get(player, "inventory")
    );
    const item = createItem(
      world,
      itemOf(1),
      here
        .copy()
        .add(
          Vector.create(
            Math.sqrt(defaultDataConfig.items.pickupSqrRadius) + 0.5,
            0
          )
        )
    );

    runPickup(world);

    expect(world.entities.get(player, "inventory")).toEqual(startingInventory);
    expect(world.entities.optGet(item, "position")).toBeDefined();
  });

  describe("of a dropped item", () => {
    const away = Vector.create(
      Math.sqrt(defaultDataConfig.items.pickupSqrRadius) + 0.5,
      0
    );

    /** A player standing on an item they dropped. */
    const dropper = () => {
      const world = new World();
      const player = createPlayer(world, here.copy());
      const item = createItem(world, itemOf(1), here.copy(), player);
      const standAt = (position: Vector<2>) => {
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

      standAt(here.copy().add(away));

      expect(world.entities.optGet(item, "pickupDenied")).toBeUndefined();
      expect(held()).toBeUndefined();

      standAt(here.copy());

      expect(held()).toEqual(contentsOf(1));
      expect(world.entities.optGet(item, "position")).toBeUndefined();
    });

    it("can be picked up by another player straight away", () => {
      const { world, held } = dropper();
      const other = createPlayer(world, here.copy());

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
    const holder = createItem(world, itemOf(heldCount), Vector.zero(2));
    const other = createItem(world, itemOf(2), Vector.zero(2));

    runPickup(world);

    expect(world.entities.get(holder, "inventory").items[itemType]).toEqual(
      contentsOf(heldCount)
    );
    expect(world.entities.optGet(other, "position")).toBeDefined();
  });

  it("marks the player dirty when it picks something up", () => {
    const world = new World();
    const player = createPlayer(world, here.copy());
    createItem(world, itemOf(1), here.copy());
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(world.entities.flushDirtyEntities()).toContain(player);
  });

  it("leaves the player clean when nothing is in reach", () => {
    const world = new World();
    createPlayer(world, here.copy());
    createItem(
      world,
      itemOf(1),
      here
        .copy()
        .add(
          Vector.create(
            Math.sqrt(defaultDataConfig.items.pickupSqrRadius) + 0.5,
            0
          )
        )
    );
    world.entities.flushDirtyEntities();

    runPickup(world);

    expect(world.entities.flushDirtyEntities()).toEqual([]);
  });

  describe("of what a belt carries", () => {
    const belt = (world: World, at: Vector<2>) => {
      world.structures.addStructureAt(...at.toArray(), {
        type: "conveyor",
        data: {
          facing: "right",
          length: defaultDataConfig.world.subRegionSideLength,
        },
      });
    };

    it("leaves what lies on a belt", () => {
      const world = new World();
      const player = createPlayer(world, here.copy());
      belt(world, here.copy().floor().add(0.5));
      const item = createItem(world, itemOf(1), here.copy());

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
          position: here.copy(),
          bounds: defaultDataConfig.entities.bounds.carpenter,
          facing: "right",
          process: IDLE_PROCESS,
        });
        const at = portsOfEntity(world, building)?.[port] ?? Vector.zero(2);
        const player = createPlayer(world, at.copy());
        const item = createItem(world, itemOf(1), at.copy());

        runPickup(world);

        expect(
          world.entities.get(player, "inventory").items[itemType]
        ).toBeUndefined();
        expect(world.entities.optGet(item, "position")).toBeDefined();
      }
    );
  });

  describe("by a site", () => {
    const { recipe } =
      defaultDataConfig.processing.construction.get("carpenter") ??
      raise(new Error("A carpenter can't be built"));
    const [needed = raise(new Error("Building takes nothing"))] =
      getRecipe(recipe).inputs;

    // Where the input port of a site centred on 10, 10 is, facing each way.
    const ports = {
      right: Vector.create(9.5, 9.5),
      down: Vector.create(10.5, 9.5),
      left: Vector.create(10.5, 10.5),
      up: Vector.create(9.5, 10.5),
    };

    /** A site with a belt running into its port, and `count` of an item there. */
    const fed = (
      facing: Facing,
      count: number = needed.count,
      beltFacing: Facing = facing,
      type = needed.type
    ) => {
      const world = new World();
      const site = createSite(world, Vector.create(10, 10), {
        type: "carpenter",
        facing,
      });
      const port = ports[facing];
      world.structures.addStructureAt(
        ...port.copy().sub(facingDirOf[facing]).toArray(),
        {
          type: "conveyor",
          data: {
            facing: beltFacing,
            length: defaultDataConfig.world.subRegionSideLength,
          },
        }
      );
      const item = createItem(world, { type, count }, port.copy());
      const held = (id: EntityId) =>
        world.entities.optGet(id, "inventory")?.items[type]?.count ?? 0;
      return { world, site, item, held };
    };

    it.each(FACINGS)("takes what a belt brings to its port, facing %s", dir => {
      const { world, site, item, held } = fed(dir);

      runPickup(world);

      expect(held(site)).toBe(needed.count);
      expect(world.entities.optGet(item, "position")).toBeUndefined();
    });

    it("takes only what it still lacks, leaving the rest at the port", () => {
      const { world, site, item, held } = fed("right", needed.count + 2);

      runPickup(world);
      world.entities.flushDirtyEntities();
      runPickup(world);

      expect(held(site)).toBe(needed.count);
      expect(held(item)).toBe(2);
      expect(world.entities.flushDirtyEntities()).toEqual([]);
    });

    it("leaves what it isn't built from waiting there", () => {
      const other =
        itemTypes.find(tpe =>
          getRecipe(recipe).inputs.every(input => input.type !== tpe)
        ) ?? raise(new Error("Building takes everything"));
      const { world, item, held } = fed("right", 1, "right", other);

      runPickup(world);

      expect(held(item)).toBe(1);
    });

    it("takes nothing from a belt which doesn't run into the port", () => {
      const { world, site, held } = fed("right", 1, "left");

      runPickup(world);

      expect(held(site)).toBe(0);
    });

    it("takes nothing once it is being built", () => {
      const { world, site, held } = fed("right");
      world.entities.add(site, "process", {
        type: "active",
        recipe,
        progress: 0,
      });

      runPickup(world);

      expect(held(site)).toBe(0);
    });
  });
});
