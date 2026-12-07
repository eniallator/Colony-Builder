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
  moveItems,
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

const inventoryOf = (items: Inventory["items"] = {}): Inventory => ({ items });

describe("addItemToInventory", () => {
  it("stores a copy rather than the item it was given", () => {
    const inventory = inventoryOf();
    const item = itemOf(typeA, 1);

    addItemToInventory(inventory, item);

    expect(inventory.items[typeA]).toEqual({ count: item.count });
    expect(inventory.items[typeA]).not.toBe(item);
  });

  it("does not change the item it was given when stacking", () => {
    const [held, added] = [1, 2];
    const inventory = inventoryOf({ [typeA]: { count: held } });
    const item = itemOf(typeA, added);

    addItemToInventory(inventory, item);

    expect(inventory.items[typeA]).toEqual({ count: held + added });
    expect(item).toEqual(itemOf(typeA, added));
  });

  it("does not multiply a shared item when picked up repeatedly", () => {
    const count = 1;
    const source = itemOf(typeA, count);
    const first = inventoryOf();
    const second = inventoryOf();
    const player = inventoryOf();

    addItemToInventory(first, source);
    addItemToInventory(second, source);
    mergeInventories(first, player);
    mergeInventories(second, player);

    expect(player.items[typeA]).toEqual({ count: 2 * count });
    expect(source).toEqual(itemOf(typeA, count));
  });
});

describe("mergeInventories", () => {
  it("adds counts of items already in the target", () => {
    const [fromCount, toCount] = [1, 2];
    const from = inventoryOf({ [typeA]: { count: fromCount } });
    const to = inventoryOf({ [typeA]: { count: toCount } });

    mergeInventories(from, to);

    expect(to.items[typeA]).toEqual({ count: fromCount + toCount });
  });

  it("moves over items the target does not have", () => {
    const [fromCount, toCount] = [1, 2];
    const from = inventoryOf({ [typeA]: { count: fromCount } });
    const to = inventoryOf({ [typeB]: { count: toCount } });

    mergeInventories(from, to);

    expect(to.items[typeA]).toEqual({ count: fromCount });
    expect(to.items[typeB]).toEqual({ count: toCount });
  });

  it("leaves nothing remaining", () => {
    expect(
      mergeInventories(inventoryOf({ [typeA]: { count: 1 } }), inventoryOf())
    ).toBeNull();
  });

  it("moves nothing from an emptied slot", () => {
    const to = inventoryOf();

    mergeInventories(inventoryOf({ [typeA]: undefined }), to);

    expect(to).toStrictEqual(inventoryOf());
  });
});

describe("takeFromInventory", () => {
  const holding = (count: number) => inventoryOf({ [typeA]: { count } });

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
      expect(inventory.items[typeA]).toBeUndefined();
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

const holdingBoth = () =>
  inventoryOf({ [typeA]: { count: 3 }, [typeB]: { count: 1 } });

describe("takeItems", () => {
  it("takes everything when no items are named", () => {
    const inventory = holdingBoth();

    expect(takeItems(inventory)).toEqual(
      expect.arrayContaining([itemOf(typeA, 3), itemOf(typeB, 1)])
    );
    expect(inventory).toEqual(inventoryOf());
  });

  it("takes only the items named, up to the count of each", () => {
    const inventory = holdingBoth();

    expect(takeItems(inventory, [itemOf(typeA, 2)])).toEqual([
      itemOf(typeA, 2),
    ]);
    expect(inventory.items).toEqual({
      ...holdingBoth().items,
      [typeA]: { count: 1 },
    });
  });

  it("takes what there is of an item asked for in greater number", () => {
    expect(takeItems(holdingBoth(), [itemOf(typeB, 5)])).toEqual([
      itemOf(typeB, 1),
    ]);
  });
});

describe("moveItems", () => {
  it("moves everything into an inventory without limits", () => {
    const from = holdingBoth();
    const to = inventoryOf();

    moveItems(from, to);

    expect(to).toEqual(holdingBoth());
    expect(from).toEqual(inventoryOf());
  });

  it("moves only the types which are taken", () => {
    const from = holdingBoth();
    const to: Inventory = { items: {}, types: [typeA] };

    expect(moveItems(from, to)).toEqual([itemOf(typeA, 3)]);
    expect(to.items).toEqual({ [typeA]: { count: 3 } });
    expect(from.items).toEqual({ [typeB]: { count: 1 } });
  });

  it("moves no more than there is room for", () => {
    const from = holdingBoth();
    const to: Inventory = {
      items: { [typeA]: { count: 1 } },
      max: new Map([[typeA, 2]]),
    };

    // Asked for twice, the room is only filled once.
    moveItems(from, to, [itemOf(typeA, 1), itemOf(typeA, 1)]);

    expect(to.items[typeA]).toEqual({ count: 2 });
    expect(from.items[typeA]).toEqual({ count: 2 });
  });

  it("moves none into an inventory already over its limit", () => {
    const to: Inventory = {
      items: { [typeA]: { count: 5 } },
      max: new Map([[typeA, 2]]),
    };

    expect(moveItems(holdingBoth(), to, [itemOf(typeA, 1)])).toEqual([]);
    expect(to.items[typeA]).toEqual({ count: 5 });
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
      inventoryOf({ [typeA]: undefined, [typeB]: held }),
      Vector.zero(2),
      world,
      unsafeEntityId(1)
    );

    const dropped = world.entities
      .query("inventory")
      .map(id => world.entities.get(id, "inventory"));
    expect(dropped).toStrictEqual([inventoryOf({ [typeB]: held })]);
  });
});
