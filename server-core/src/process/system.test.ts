import { createPile, itemIds, World, type Item } from "@colony-builder/shared";
import { timeStep } from "@colony-builder/shared/testing";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { processSystem } from "./system.ts";

const [itemId] = itemIds;
const output: Item = { id: itemId, count: 2, data: true };

const run = (world: World) => {
  processSystem({
    world,
    time: timeStep(1),
    players: new Map(),
    lastPositions: new Map(),
  });
};

const processing = (progress: number) => {
  const world = new World();
  const pile = createPile(world, Vector.zero(2));
  world.entities.add(pile, "process", {
    inputs: [],
    outputs: [output],
    progress,
  });
  return { world, pile };
};

describe("processSystem", () => {
  it("ends a finished process, putting its outputs in the world", () => {
    const { world, pile } = processing(1);

    run(world);

    expect(world.entities.optGet(pile, "process")).toBeUndefined();
    expect(
      world.entities
        .query("canPickup")
        .map(id => world.entities.get(id, "inventory"))
    ).toEqual([{ [itemId]: { count: output.count, data: output.data } }]);
  });

  it("leaves a process which isn't finished", () => {
    const { world, pile } = processing(0.5);

    run(world);

    expect(world.entities.get(pile, "process").progress).toBe(0.5);
    expect(world.entities.query("canPickup")).toEqual([]);
  });
});
