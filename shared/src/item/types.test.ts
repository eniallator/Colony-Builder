import { raise } from "niall-utils/core";
import { describe, expect, it } from "vitest";

import {
  encInventory,
  encItem,
  itemTypes,
  type Inventory,
  type Item,
} from "./types.ts";

const [typeA] = itemTypes;
const typeB =
  itemTypes.find(tpe => tpe !== typeA) ??
  raise(new Error("There is only one item type"));

describe("encItem", () => {
  const count = 1;

  it("round-trips an item", () => {
    const item: Item = { type: typeA, count };

    expect(encItem.decode(encItem.encode(item))).toEqual(item);
  });

  it("rejects data that does not match the item's data encoding", () => {
    expect(encItem.guard({ type: typeA, count, data: { any: "thing" } })).toBe(
      false
    );
  });

  it("rejects an unknown item id", () => {
    expect(encItem.guard({ type: "not an item type", count })).toBe(false);
  });

  it("only accepts non-negative integer counts", () => {
    expect(encItem.guard({ type: typeA, count: 0 })).toBe(true);
    expect(encItem.guard({ type: typeA, count: -1 })).toBe(false);
    expect(encItem.guard({ type: typeA, count: 1.5 })).toBe(false);
  });
});

describe("encInventory", () => {
  it.each([
    {
      type: "perItem",
      maxPerItem: new Map([[typeA, 3]]),
      showEmpty: true,
    },
    { type: "total", total: 3 },
  ] as const)("round-trips with $type limits", limits => {
    const inventory: Inventory = {
      items: { [typeA]: { count: 1 }, [typeB]: { count: 2 } },
      types: [typeA, typeB],
      limits,
    };

    expect(encInventory.decode(encInventory.encode(inventory))).toEqual(
      inventory
    );
  });
});
