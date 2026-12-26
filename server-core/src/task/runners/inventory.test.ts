import {
  getWorldConfig,
  itemTypes,
  unsafeEntityId,
  World,
  type DropInventory,
  type EntityId,
  type Inventory,
  type Pos,
  type TransferInventory,
} from "@colony-builder/shared";
import { droppedItems, taskContext } from "@colony-builder/shared/testing";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { dropInventoryRunner, transferInventoryRunner } from "./inventory.ts";

const { items, placing, tasks } = getWorldConfig();
const [itemType] = itemTypes;
const tile: Pos = [5, 5];
const tileMiddle = vector.add(tile, 0.5);
const far: Pos = [0, 0];

const holding = (count: number): Inventory => ({
  items: { [itemType]: { count } },
});

const countOf = (inventory: Inventory) => inventory.items[itemType]?.count ?? 0;

// An id no entity in these worlds is given.
const nobody = unsafeEntityId(1000);

describe("dropInventoryRunner.validate", () => {
  const validate = (target: Pos | undefined, repeat: boolean) =>
    dropInventoryRunner.validate({
      world: new World(),
      id: nobody,
      task: { type: "dropInventory", ...(target != null && { target }) },
      repeat,
    });

  it("is always allowed to start", () => {
    expect(validate(undefined, false)).toBe(true);
  });

  it("is only queued again when it has a target to drop on", () => {
    expect(validate(undefined, true)).toBe(false);
    expect(validate(tile, true)).toBe(true);
  });
});

describe("transferInventoryRunner.validate", () => {
  const holder = (world: World, type?: "player" | "robot") =>
    world.entities.spawn({
      position: tile,
      inventory: { items: {} },
      ...(type != null && { type }),
    });

  const validate = (
    world: World,
    targetId: EntityId,
    {
      id = nobody,
      direction = "give",
      repeat = false,
    }: {
      id?: EntityId;
      direction?: TransferInventory["direction"];
      repeat?: boolean;
    } = {}
  ) =>
    transferInventoryRunner.validate({
      world,
      id,
      task: { type: "transferInventory", targetId, direction },
      repeat,
    });

  it("is allowed for a target which can hold items", () => {
    const world = new World();

    expect(validate(world, holder(world))).toBe(true);
  });

  it("is refused for a target which can't hold items", () => {
    const world = new World();
    const target = world.entities.spawn({ position: tile });

    expect(validate(world, target)).toBe(false);
  });

  it("is refused for a target which has gone", () => {
    expect(validate(new World(), nobody)).toBe(false);
  });

  it("is refused with itself", () => {
    const world = new World();
    const id = holder(world);

    expect(validate(world, id, { id })).toBe(false);
  });

  it("is refused for taking from a player, but not for giving to one", () => {
    const world = new World();
    const player = holder(world, "player");

    expect(validate(world, player, { direction: "take" })).toBe(false);
    expect(validate(world, player, { direction: "give" })).toBe(true);
  });

  it.each(["give", "take"] as const)(
    "is refused for a %s with a readonly inventory",
    direction => {
      const world = new World();
      const target = world.entities.spawn({
        position: tile,
        inventory: { items: {}, readonly: true },
      });

      expect(validate(world, target, { direction })).toBe(false);
    }
  );

  it("is queued again for a robot, but not for a player", () => {
    const world = new World();
    const target = holder(world);
    const robot = holder(world, "robot");
    const player = holder(world, "player");

    expect(validate(world, target, { id: robot, repeat: true })).toBe(true);
    expect(validate(world, target, { id: player, repeat: true })).toBe(false);
  });
});

describe("dropInventoryRunner.run", () => {
  const spawnHolder = (world: World, at: Pos, count = 2) =>
    world.entities.spawn({ position: at, inventory: holding(count) });

  const dropOnTile: DropInventory = { type: "dropInventory", target: tile };

  it("sends the entity to within reach of the drop target", () => {
    const world = new World();
    const id = spawnHolder(world, far);

    const result = dropInventoryRunner.run(taskContext(world, id, dropOnTile));

    expect(result.done).toBe(false);
    expect(
      vector.distTo(world.entities.get(id, "destination"), tileMiddle)
    ).toBeLessThan(tasks.radius);
    expect(countOf(world.entities.get(id, "inventory"))).toBe(2);
  });

  it("does not set a new destination while one is pending", () => {
    const world = new World();
    const id = spawnHolder(world, far);
    const pending: Pos = [1, 1];
    world.entities.add(id, "destination", pending);

    dropInventoryRunner.run(taskContext(world, id, dropOnTile));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("is done at once without an inventory", () => {
    const world = new World();
    const id = world.entities.spawn({ position: far });

    const result = dropInventoryRunner.run(taskContext(world, id, dropOnTile));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("drops everything on the ground once in reach", () => {
    const world = new World();
    const id = spawnHolder(world, tileMiddle);

    const result = dropInventoryRunner.run(taskContext(world, id, dropOnTile));

    expect(result).toEqual({ done: true });
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
    expect(droppedItems(world)).toEqual([holding(2)]);
  });

  it("scatters what it drops around the middle of the tile", () => {
    const world = new World();
    const id = spawnHolder(world, tileMiddle);

    dropInventoryRunner.run(taskContext(world, id, dropOnTile));

    for (const dropped of world.entities.query("canPickup")) {
      expect(
        vector.distTo(world.entities.get(dropped, "position"), tileMiddle)
      ).toBeLessThanOrEqual(items.dropJitterRadius * Math.SQRT2);
    }
  });

  it("drops from the dropper's inventory alone", () => {
    const world = new World();
    const dropper = spawnHolder(world, tileMiddle);
    const bystander = spawnHolder(world, tileMiddle);

    dropInventoryRunner.run(taskContext(world, dropper, dropOnTile));

    expect(countOf(world.entities.get(bystander, "inventory"))).toBe(2);
  });

  describe("on the spot", () => {
    const quickDrop: DropInventory = {
      type: "dropInventory",
      items: [{ type: itemType, count: 1 }],
    };

    it("puts just the items named at the entity's feet, straight away", () => {
      const world = new World();
      const id = spawnHolder(world, far);

      const result = dropInventoryRunner.run(taskContext(world, id, quickDrop));

      expect(result).toEqual({ done: true });
      expect(countOf(world.entities.get(id, "inventory"))).toBe(1);
      expect(droppedItems(world)).toEqual([holding(1)]);
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    });
  });
});

describe("transferInventoryRunner.run", () => {
  // An entity holding two of an item, beside another holding one of it.
  const beside = (
    direction: TransferInventory["direction"],
    from: Pos = tileMiddle
  ) => {
    const world = new World();
    const id = world.entities.spawn({ position: from, inventory: holding(2) });
    const targetId = world.entities.spawn({
      position: tileMiddle,
      inventory: holding(1),
    });
    const task: TransferInventory = {
      type: "transferInventory",
      targetId,
      direction,
    };
    const held = (of: EntityId) => countOf(world.entities.get(of, "inventory"));
    return { world, id, targetId, task, held };
  };

  it.each([
    ["give", 0, 3],
    ["take", 3, 0],
  ] as const)("moves everything on a %s", (direction, mine, theirs) => {
    const { world, id, targetId, task, held } = beside(direction);
    world.entities.flushDirtyEntities();

    const result = transferInventoryRunner.run(taskContext(world, id, task));

    expect(result).toEqual({ done: true });
    expect(held(id)).toBe(mine);
    expect(held(targetId)).toBe(theirs);
    expect(world.entities.flushDirtyEntities().keys()).toContain(targetId);
  });

  it("moves only the items named, up to the count of each", () => {
    const { world, id, targetId, task, held } = beside("give");

    transferInventoryRunner.run(
      taskContext(world, id, {
        ...task,
        items: [{ type: itemType, count: 1 }],
      })
    );

    expect(held(id)).toBe(1);
    expect(held(targetId)).toBe(2);
  });

  it.each(["give", "take"] as const)(
    "leaves everyone else's inventory alone on a %s",
    direction => {
      const { world, id, task, held } = beside(direction);
      const bystander = world.entities.spawn({
        position: tileMiddle,
        inventory: holding(5),
      });

      transferInventoryRunner.run(taskContext(world, id, task));

      expect(held(bystander)).toBe(5);
    }
  );

  it("walks to within the placing radius first", () => {
    const outOfReach = vector.add(tileMiddle, [placing.radius + 1, 0]);
    const { world, id, targetId, task, held } = beside("give", outOfReach);

    const result = transferInventoryRunner.run(taskContext(world, id, task));

    expect(result.done).toBe(false);
    expect(
      vector.distTo(world.entities.get(id, "destination"), tileMiddle)
    ).toBeLessThan(placing.radius);
    expect(held(id)).toBe(2);
    expect(held(targetId)).toBe(1);
  });

  it("is done at once when the target has gone", () => {
    const { world, id, targetId, task, held } = beside("give");
    world.entities.despawn(targetId);

    const result = transferInventoryRunner.run(taskContext(world, id, task));

    expect(result).toEqual({ done: true });
    expect(held(id)).toBe(2);
  });

  it("is done at once when the target holds nothing", () => {
    const { world, id, targetId, task, held } = beside("give");
    world.entities.delete(targetId, "inventory");

    const result = transferInventoryRunner.run(taskContext(world, id, task));

    expect(result).toEqual({ done: true });
    expect(held(id)).toBe(2);
  });

  it("is done at once for an entity with nowhere to hold items", () => {
    const { world, id, targetId, task, held } = beside("take");
    world.entities.delete(id, "inventory");

    const result = transferInventoryRunner.run(taskContext(world, id, task));

    expect(result).toEqual({ done: true });
    expect(held(targetId)).toBe(1);
  });
});
