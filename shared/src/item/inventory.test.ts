import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultWorldConfig, setWorldConfig } from "../config/index.ts";
import type { Pos } from "../geometry/pos.ts";
import { createItem } from "../world/entity/create/item.ts";
import { unsafeEntityId } from "../world/entity/id.ts";
import { allEntityTypes } from "../world/entity/types.ts";
import { World } from "../world/world.ts";
import {
  addItemToInventory,
  dropInventory,
  dropItem,
  heldIn,
  moveItems,
  takeFromInventory,
  takeItems,
} from "./inventory.ts";
import { itemTypes, type Inventory, type Item } from "./types.ts";

// What an item on the ground is made of is not under test here.
vi.mock(import("../world/entity/create/item.ts"), async importOriginal => ({
  ...(await importOriginal()),
  createItem: vi.fn(),
}));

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
    moveItems(first, player);
    moveItems(second, player);

    expect(player.items[typeA]).toEqual({ count: 2 * count });
    expect(source).toEqual(itemOf(typeA, count));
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

  it("adds to what is already held", () => {
    const [fromCount, toCount] = [1, 2];
    const to = inventoryOf({ [typeA]: { count: toCount } });

    moveItems(inventoryOf({ [typeA]: { count: fromCount } }), to);

    expect(to.items[typeA]).toEqual({ count: fromCount + toCount });
  });

  it("moves nothing from an emptied slot", () => {
    const to = inventoryOf();

    moveItems(inventoryOf({ [typeA]: undefined }), to);

    expect(to).toStrictEqual(inventoryOf());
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
      limits: { maxPerItem: new Map([[typeA, 2]]) },
    };

    // Asked for twice, the room is only filled once.
    moveItems(from, to, [itemOf(typeA, 1), itemOf(typeA, 1)]);

    expect(to.items[typeA]).toEqual({ count: 2 });
    expect(from.items[typeA]).toEqual({ count: 2 });
  });

  it("moves none into an inventory already over its limit", () => {
    const to: Inventory = {
      items: { [typeA]: { count: 5 } },
      limits: { maxPerItem: new Map([[typeA, 2]]) },
    };

    expect(moveItems(holdingBoth(), to, [itemOf(typeA, 1)])).toEqual([]);
    expect(to.items[typeA]).toEqual({ count: 5 });
  });

  describe("for an owner with a capacity", () => {
    const [owner] = allEntityTypes;
    const capacity = 5;

    beforeEach(() => {
      setWorldConfig({
        ...defaultWorldConfig,
        entities: {
          ...defaultWorldConfig.entities,
          capacities: { [owner]: capacity },
        },
      });
    });

    afterEach(() => {
      setWorldConfig(defaultWorldConfig);
    });

    it("moves no more than the capacity, whatever the type", () => {
      const to = inventoryOf({ [typeA]: { count: capacity - 2 } });

      moveItems(holdingBoth(), to, undefined, owner);

      expect(heldIn(to)).toBe(capacity);
    });

    it("puts the limits of the inventory itself first", () => {
      const to: Inventory = {
        items: { [typeA]: { count: capacity } },
        limits: { maxPerItem: new Map() },
      };

      moveItems(holdingBoth(), to, undefined, owner);

      expect(heldIn(to)).toBeGreaterThan(capacity);
    });
  });

  it("leaves a type a per item limit doesn't name unlimited", () => {
    const from = holdingBoth();
    const held = heldIn(from);
    const to: Inventory = {
      items: {},
      limits: { maxPerItem: new Map() },
    };

    moveItems(from, to);

    expect(heldIn(to)).toBe(held);
  });
});

describe("heldIn", () => {
  it("counts every type together, and nothing for what has run out", () => {
    expect(
      heldIn({ items: { [typeA]: { count: 2 }, [typeB]: undefined } })
    ).toBe(2);
  });
});

describe("dropItem", () => {
  beforeEach(() => {
    vi.mocked(createItem).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("puts the item scattered from the position, denying whoever dropped it", () => {
    const random = 0.75;
    const { dropJitterRadius } = defaultWorldConfig.items;
    vi.spyOn(Math, "random").mockReturnValue(random);
    const world = new World();
    const position: Pos = [3, 4];
    const droppedBy = unsafeEntityId(7);
    const item = itemOf(typeA, 1);

    dropItem(item, position, world, droppedBy);

    expect(createItem).toHaveBeenCalledExactlyOnceWith(
      world,
      item,
      vector.add(position, (random - 0.5) * 2 * dropJitterRadius),
      droppedBy
    );
    expect(position).toEqual([3, 4]);
  });
});

describe("dropInventory", () => {
  beforeEach(() => {
    vi.mocked(createItem).mockReset();
  });

  it("drops each item of the inventory, taking it out", () => {
    const world = new World();
    const droppedBy = unsafeEntityId(1);
    const inventory = inventoryOf({
      [typeA]: { count: 1 },
      [typeB]: { count: 2 },
    });

    dropInventory(inventory, [0, 0], world, droppedBy);

    expect(createItem).toHaveBeenCalledTimes(2);
    expect(createItem).toHaveBeenCalledWith(
      world,
      itemOf(typeA, 1),
      expect.anything(),
      droppedBy
    );
    expect(createItem).toHaveBeenCalledWith(
      world,
      itemOf(typeB, 2),
      expect.anything(),
      droppedBy
    );
    expect(takeItems(inventory)).toEqual([]);
  });

  it("drops only the items it is given", () => {
    const world = new World();
    const inventory = inventoryOf({
      [typeA]: { count: 1 },
      [typeB]: { count: 2 },
    });

    dropInventory(inventory, [0, 0], world, unsafeEntityId(1), [
      itemOf(typeB, 1),
    ]);

    expect(createItem).toHaveBeenCalledExactlyOnceWith(
      world,
      itemOf(typeB, 1),
      expect.anything(),
      unsafeEntityId(1)
    );
    expect(inventory.items[typeB]).toEqual({ count: 1 });
    expect(inventory.items[typeA]).toEqual({ count: 1 });
  });

  it("drops nothing for an emptied slot", () => {
    const world = new World();
    const held = { count: 1 };

    dropInventory(
      inventoryOf({ [typeA]: undefined, [typeB]: held }),
      [0, 0],
      world,
      unsafeEntityId(1)
    );

    expect(createItem).toHaveBeenCalledExactlyOnceWith(
      world,
      itemOf(typeB, held.count),
      expect.anything(),
      unsafeEntityId(1)
    );
  });
});
