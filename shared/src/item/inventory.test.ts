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
} from "./inventory.ts";
import { itemIds, type Inventory, type Item, type ItemData } from "./types.ts";

const [idA, idB] = itemIds;
const data: ItemData<typeof idA> = true;

const itemOf = (id: Item["id"], count: number): Item => ({ id, count, data });

describe("addItemToInventory", () => {
  it("stores a copy rather than the item it was given", () => {
    const inventory: Inventory = {};
    const item = itemOf(idA, 1);

    addItemToInventory(inventory, item);

    expect(inventory[idA]).toEqual({ count: item.count, data });
    expect(inventory[idA]).not.toBe(item);
  });

  it("does not change the item it was given when stacking", () => {
    const [held, added] = [1, 2];
    const inventory: Inventory = { [idA]: { count: held, data } };
    const item = itemOf(idA, added);

    addItemToInventory(inventory, item);

    expect(inventory[idA]).toEqual({ count: held + added, data });
    expect(item).toEqual(itemOf(idA, added));
  });

  it("does not multiply a shared item when picked up repeatedly", () => {
    const count = 1;
    const source = itemOf(idA, count);
    const first: Inventory = {};
    const second: Inventory = {};
    const player: Inventory = {};

    addItemToInventory(first, source);
    addItemToInventory(second, source);
    mergeInventories(first, player);
    mergeInventories(second, player);

    expect(player[idA]).toEqual({ count: 2 * count, data });
    expect(source).toEqual(itemOf(idA, count));
  });
});

describe("mergeInventories", () => {
  it("adds counts of items already in the target", () => {
    const [fromCount, toCount] = [1, 2];
    const from: Inventory = { [idA]: { count: fromCount, data } };
    const to: Inventory = { [idA]: { count: toCount, data } };

    mergeInventories(from, to);

    expect(to[idA]).toEqual({ count: fromCount + toCount, data });
  });

  it("moves over items the target does not have", () => {
    const [fromCount, toCount] = [1, 2];
    const from: Inventory = { [idA]: { count: fromCount, data } };
    const to: Inventory = { [idB]: { count: toCount, data } };

    mergeInventories(from, to);

    expect(to[idA]).toEqual({ count: fromCount, data });
    expect(to[idB]).toEqual({ count: toCount, data });
  });

  it("leaves nothing remaining", () => {
    expect(mergeInventories({ [idA]: { count: 1, data } }, {})).toBeNull();
  });

  it("moves nothing from an emptied slot", () => {
    const to: Inventory = {};

    mergeInventories({ [idA]: undefined }, to);

    expect(to).toStrictEqual({});
  });
});

describe("takeFromInventory", () => {
  const holding = (count: number): Inventory => ({ [idA]: { count, data } });

  it("takes as many as asked for, leaving the rest", () => {
    const [held, wanted] = [3, 1];
    const inventory = holding(held);

    expect(takeFromInventory(inventory, idA, wanted)).toEqual(
      itemOf(idA, wanted)
    );
    expect(inventory).toEqual(holding(held - wanted));
  });

  it.each([0, 1])(
    "empties the slot when asked for all held and %i more",
    extra => {
      const held = 2;
      const inventory = holding(held);

      expect(takeFromInventory(inventory, idA, held + extra)).toEqual(
        itemOf(idA, held)
      );
      expect(inventory[idA]).toBeUndefined();
    }
  );

  it("takes nothing of an item which isn't held", () => {
    const inventory = holding(1);

    expect(takeFromInventory(inventory, idB, 1)).toBeNull();
    expect(inventory).toEqual(holding(1));
  });
});

describe("dropItem", () => {
  it("scatters the item from the position, denying whoever dropped it", () => {
    const [random, jitter] = [0.5, 2];
    vi.spyOn(Math, "random").mockReturnValue(random);
    const world = new World();
    const position = Vector.create(3, 4);
    const droppedBy = unsafeEntityId(7);

    dropItem(itemOf(idA, 1), position, world, droppedBy, jitter);

    const [dropped = droppedBy, ...others] = world.entities.query("canPickup");
    expect(others).toEqual([]);
    expect(world.entities.get(dropped, "position")).toEqual(
      position.copy().add(random * jitter)
    );
    expect(world.entities.get(dropped, "pickupDenied")).toBe(droppedBy);
    expect(position).toEqual(Vector.create(3, 4));
    vi.restoreAllMocks();
  });
});

describe("dropInventory", () => {
  it("drops nothing for an emptied slot", () => {
    const world = new World();
    const held = { count: 1, data };

    dropInventory(
      { [idA]: undefined, [idB]: held },
      Vector.zero(2),
      world,
      unsafeEntityId(1)
    );

    const dropped = world.entities
      .query("inventory")
      .map(id => world.entities.get(id, "inventory"));
    expect(dropped).toStrictEqual([{ [idB]: held }]);
  });
});
