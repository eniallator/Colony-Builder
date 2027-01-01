import { describe, expect, it } from "vitest";

import { getWorldConfig } from "../../config/index.ts";
import type { Pos } from "../../geometry/pos.ts";
import { movingEntityTypes, World } from "../../world/index.ts";
import { selfMovementSystem } from "./self.ts";
import { timeStep } from "#test/time";

const [type] = movingEntityTypes;

const spawnMover = (world: World, position: Pos, destination: Pos) =>
  world.entities.spawn({ type, position, destination });

// Steps for as long as it takes to walk `distance` tiles.
const walk = (world: World, distance: number) => {
  const speed = getWorldConfig().entities.speeds[type];
  selfMovementSystem({ world, time: timeStep(distance / speed) });
};

describe("selfMovementSystem", () => {
  it("moves towards the destination by its type's speed", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [10, 0]);

    walk(world, 3);

    expect(world.entities.get(id, "position")).toStrictEqual([
      expect.closeTo(3),
      0,
    ]);
    expect(world.entities.optGet(id, "destination")).toBeDefined();
  });

  it("moves along a diagonal at the same speed", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [30, 40]);

    walk(world, 5);

    expect(world.entities.get(id, "position")).toStrictEqual([
      expect.closeTo(3),
      expect.closeTo(4),
    ]);
  });

  it.each([1, 2])(
    "arrives at a destination %i tiles off when in reach of it",
    distance => {
      const world = new World();
      const id = spawnMover(world, [0, 0], [distance, 0]);

      walk(world, 2);

      expect(world.entities.get(id, "position")).toStrictEqual([distance, 0]);
      expect(world.entities.optGet(id, "destination")).toBeUndefined();
    }
  );

  it("does not move an entity that has arrived", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [10, 0]);

    walk(world, 20);
    walk(world, 20);

    expect(world.entities.get(id, "position")).toStrictEqual([10, 0]);
  });

  it("ignores what has no destination, or doesn't walk", () => {
    const world = new World();
    const idle = world.entities.spawn({ type, position: [1, 1] });
    const item = world.entities.spawn({
      type: "item",
      position: [1, 1],
      destination: [9, 9],
    });

    walk(world, 3);

    expect(world.entities.get(idle, "position")).toStrictEqual([1, 1]);
    expect(world.entities.get(item, "position")).toStrictEqual([1, 1]);
  });
});
