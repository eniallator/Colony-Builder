import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { itemTypes, type Item } from "../../item/types.ts";
import { World } from "../index.ts";
import { createItem } from "./item.ts";

describe("createItem", () => {
  const [itemType] = itemTypes;
  const item: Item = { type: itemType, count: 1 };

  it("spawns a pickable, conveyable item holding the given item", () => {
    const world = new World();
    const id = createItem(world, item, Vector.zero(2));

    expect(world.entities.get(id, "type")).toBe("item");
    expect(world.entities.get(id, "position").toArray()).toEqual([0, 0]);
    expect(world.entities.get(id, "canPickup")).toBe(true);
    expect(world.entities.get(id, "conveyable")).toBe(true);
    expect(world.entities.get(id, "inventory")).toEqual({
      [itemType]: { count: item.count },
    });
    expect(world.entities.optGet(id, "speed")).toBeUndefined();
  });

  it("denies nobody picking it up unless somebody dropped it", () => {
    const world = new World();
    const id = createItem(world, item, Vector.zero(2));

    expect(world.entities.optGet(id, "pickupDenied")).toBeUndefined();
  });

  it("denies whoever dropped it", () => {
    const world = new World();
    const droppedBy = world.entities.spawn();
    const id = createItem(world, item, Vector.zero(2), droppedBy);

    expect(world.entities.get(id, "pickupDenied")).toBe(droppedBy);
  });

  it("spawns at the given position", () => {
    const world = new World();
    const id = createItem(world, item, Vector.create(-1, 2));

    expect(world.entities.get(id, "position").toArray()).toEqual([-1, 2]);
  });
});
