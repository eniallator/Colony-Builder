import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { describe, expect, it, vi } from "vitest";

import { unsafeEntityId } from "../world/entity/id.ts";
import { World } from "../world/world.ts";
import {
  addItemToInventory,
  dropInventory,
  dropItem,
  mergeInventories,
  takeFromInventory,
  takeItems,
} from "./inventory.ts";
import { itemTypes, type Inventory, type Item } from "./types.ts";

const [typeA] = itemTypes;
const typeB =
  itemTypes.find(tpe => tpe !== typeA) ??
  raise(new Error("There is only one item type"));

const itemOf = (tpe: Item["type"], count: number): Item => ({
  type: tpe,
  count,
});

describe("addItemToInventory", () => {
  it("stores a copy rather than the item it was given", () => {
    const inventory: Inventory = {};
    const item = itemOf(typeA, 1);

    addItemToInventory(inventory, item);

    expect(inventory[typeA]).toEqual({ count: item.count });
    expect(inventory[typeA]).not.toBe(item);
  });

  it("does not change the item it was given when stacking", () => {
    const [held, added] = [1, 2];
    const inventory: Inventory = { [typeA]: { count: held } };
    const item = itemOf(typeA, added);

    addItemToInventory(inventory, item);

    expect(inventory[typeA]).toEqual({ count: held + added });
    expect(item).toEqual(itemOf(typeA, added));
  });

  it("does not multiply a shared item when picked up repeatedly", () => {
    const count = 1;
    const source = itemOf(typeA, count);
    const first: Inventory = {};
    const second: Inventory = {};
    const player: Inventory = {};

    addItemToInventory(first, source);
    addItemToInventory(second, source);
    mergeInventories(first, player);
    mergeInventories(second, player);

    expect(player[typeA]).toEqual({ count: 2 * count });
    expect(source).toEqual(itemOf(typeA, count));
  });
});

describe("mergeInventories", () => {
  it("adds counts of items already in the target", () => {
    const [fromCount, toCount] = [1, 2];
    const from: Inventory = { [typeA]: { count: fromCount } };
    const to: Inventory = { [typeA]: { count: toCount } };

    mergeInventories(from, to);

    expect(to[typeA]).toEqual({ count: fromCount + toCount });
  });

  it("moves over items the target does not have", () => {
    const [fromCount, toCount] = [1, 2];
    const from: Inventory = { [typeA]: { count: fromCount } };
    const to: Inventory = { [typeB]: { count: toCount } };

    mergeInventories(from, to);

    expect(to[typeA]).toEqual({ count: fromCount });
    expect(to[typeB]).toEqual({ count: toCount });
  });

  it("leaves nothing remaining", () => {
    expect(mergeInventories({ [typeA]: { count: 1 } }, {})).toBeNull();
  });

  it("moves nothing from an emptied slot", () => {
    const to: Inventory = {};

    mergeInventories({ [typeA]: undefined }, to);

    expect(to).toStrictEqual({});
  });
});

describe("takeFromInventory", () => {
  const holding = (count: number): Inventory => ({ [typeA]: { count } });

  it("takes as many as asked for, leaving the rest", () => {
    const [held, wanted] = [3, 1];
    const inventory = holding(held);

    expect(takeFromInventory(inventory, typeA, wanted)).toEqual(
      itemOf(typeA, wanted)
    );
    expect(inventory).toEqual(holding(held - wanted));
  });

  it.each([0, 1])(
    "empties the slot when asked for all held and %i more",
    extra => {
      const held = 2;
      const inventory = holding(held);

      expect(takeFromInventory(inventory, typeA, held + extra)).toEqual(
        itemOf(typeA, held)
      );
      expect(inventory[typeA]).toBeUndefined();
    }
  );

  it.each([
    ["of an item which isn't held", typeB, 1],
    ["when asked for none", typeA, 0],
  ])("takes nothing %s", (_name, tpe, count) => {
    const inventory = holding(1);

    expect(takeFromInventory(inventory, tpe, count)).toBeNull();
    expect(inventory).toEqual(holding(1));
  });
});

describe("takeItems", () => {
  const holding = (): Inventory => ({
    [typeA]: { count: 3 },
    [typeB]: { count: 1 },
  });

  it("takes everything when no items are named", () => {
    const inventory = holding();

    expect(takeItems(inventory)).toEqual(
      expect.arrayContaining([itemOf(typeA, 3), itemOf(typeB, 1)])
    );
    expect(inventory).toEqual({});
  });

  it("takes only the items named, up to the count of each", () => {
    const inventory = holding();

    expect(takeItems(inventory, [itemOf(typeA, 2)])).toEqual([
      itemOf(typeA, 2),
    ]);
    expect(inventory).toEqual({ ...holding(), [typeA]: { count: 1 } });
  });

  it("takes what there is of an item asked for in greater number", () => {
    expect(takeItems(holding(), [itemOf(typeB, 5)])).toEqual([
      itemOf(typeB, 1),
    ]);
  });
});

describe("dropItem", () => {
  it("scatters the item from the position, denying whoever dropped it", () => {
    const [random, jitter] = [0.75, 2];
    vi.spyOn(Math, "random").mockReturnValue(random);
    const world = new World();
    const position = Vector.create(3, 4);
    const droppedBy = unsafeEntityId(7);

    dropItem(itemOf(typeA, 1), position, world, droppedBy, jitter);

    const [dropped = droppedBy, ...others] = world.entities.query("canPickup");
    expect(others).toEqual([]);
    expect(world.entities.get(dropped, "position")).toEqual(
      position.copy().add((random - 0.5) * 2 * jitter)
    );
    expect(world.entities.get(dropped, "pickupDenied")).toBe(droppedBy);
    expect(position).toEqual(Vector.create(3, 4));
    vi.restoreAllMocks();
  });
});

describe("dropInventory", () => {
  it("drops nothing for an emptied slot", () => {
    const world = new World();
    const held = { count: 1 };

    dropInventory(
      { [typeA]: undefined, [typeB]: held },
      Vector.zero(2),
      world,
      unsafeEntityId(1)
    );

    const dropped = world.entities
      .query("inventory")
      .map(id => world.entities.get(id, "inventory"));
    expect(dropped).toStrictEqual([{ [typeB]: held }]);
  });
});
