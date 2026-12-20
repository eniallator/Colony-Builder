import {
  buildingTypes,
  dropItem,
  itemTypes,
  World,
  type EntityType,
  type Item,
  type Pos,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { yieldItems } from "./yield.ts";

// Where things land is not under test here.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  dropItem: vi.fn(),
}));

const [type, otherType = raise(new Error("Only one item"))] = itemTypes;
const position: Pos = [5, 5];
const items: Item[] = [
  { type, count: 2 },
  { type: otherType, count: 1 },
];

beforeEach(() => {
  vi.mocked(dropItem).mockReset();
});

const spawn = (world: World, entityType: EntityType) =>
  world.entities.spawn({
    type: entityType,
    position,
    inventory: { items: { [type]: { count: 1 } } },
  });

describe("yieldItems", () => {
  it("adds them to what a building holds, marking it changed", () => {
    const world = new World();
    const id = spawn(world, buildingTypes[0]);
    world.entities.flushDirtyEntities();

    yieldItems(world, id, items);

    expect(world.entities.get(id, "inventory").items).toEqual({
      [type]: { count: 3 },
      [otherType]: { count: 1 },
    });
    expect(world.entities.flushDirtyEntities()).toContain(id);
    expect(dropItem).not.toHaveBeenCalled();
  });

  it("drops them by anything else", () => {
    const world = new World();
    const id = spawn(world, "pile");

    yieldItems(world, id, items);

    expect(dropItem).toHaveBeenCalledTimes(items.length);
    for (const item of items) {
      expect(dropItem).toHaveBeenCalledWith(item, position, world, id);
    }
    expect(world.entities.get(id, "inventory").items).toEqual({
      [type]: { count: 1 },
    });
  });
});
