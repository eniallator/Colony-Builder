import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { afterEach, describe, expect, it, vi } from "vitest";

import { itemIds } from "../item/types.ts";
import { placeableAt, placeables, type PlacementRule } from "./placeable.ts";
import { World } from "./world.ts";

// One with no rules of its own, so only those a test adds apply.
const itemId =
  itemIds.find(id => placeables[id]?.rules.length === 0) ??
  raise(new Error("Nothing can be placed anywhere"));
const placeable = placeables[itemId] ?? raise(new Error("Not placeable"));
// A tile's middle, which is where whatever covers a tile goes.
const position = Vector.create(3.5, 4.5);

describe("placeables", () => {
  it.each(Object.entries(placeables))(
    "puts what %s places at the position",
    (_id, { domain, type, place }) => {
      const world = new World();

      place(world, position);

      expect(domain).toBe("entity");
      const [id] = world.entities.query("type", "position");
      expect(id != null && world.entities.get(id, "type")).toBe(type);
      expect(id != null && world.entities.get(id, "position")).toEqual(
        position
      );
    }
  );
});

describe("placeableAt", () => {
  const { rules } = placeable;
  const own = [...rules];

  afterEach(() => {
    rules.splice(0, rules.length, ...own);
  });

  it("gives what the item places where its rules allow", () => {
    const rule = vi.fn<PlacementRule>(() => true);
    rules.push(rule);
    const world = new World();

    expect(placeableAt(world, itemId, position)).toBe(placeable);
    expect(rule).toHaveBeenCalledExactlyOnceWith(world, position);
  });

  it("gives nothing where any rule refuses", () => {
    rules.push(
      () => true,
      () => false
    );

    expect(placeableAt(new World(), itemId, position)).toBeNull();
  });

  it("gives nothing for an item which can't be placed", () => {
    const other =
      itemIds.find(id => placeables[id] == null) ??
      raise(new Error("Everything can be placed"));

    expect(placeableAt(new World(), other, position)).toBeNull();
  });
});
