import { describe, expect, it } from "vitest";

import { World } from "../../world/index.ts";
import { selfMovementSystem } from "./self.ts";
import { timeStep } from "#test/time";

const spawnMover = (
  world: World,
  position: [number, number],
  destination: [number, number],
  speed: number
) =>
  world.entities.spawn({
    position: position,
    destination: destination,
    speed,
  });

describe("selfMovementSystem", () => {
  it("moves towards the destination by speed * the time step", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [10, 0], 2);

    selfMovementSystem({ world, time: timeStep(1.5) });

    expect(world.entities.get(id, "position")).toEqual([3, 0]);
    expect(world.entities.optGet(id, "destination")).toBeDefined();
  });

  it("moves along a diagonal at the same speed", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [30, 40], 5);

    selfMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([3, 4]);
  });

  it("snaps to the destination and clears it when within reach", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [1, 0], 2);

    selfMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([1, 0]);
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("arrives when exactly in reach", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [2, 0], 2);

    selfMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([2, 0]);
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("does not move an entity that has arrived", () => {
    const world = new World();
    const id = spawnMover(world, [0, 0], [10, 0], 2);

    selfMovementSystem({ world, time: timeStep(10) });
    selfMovementSystem({ world, time: timeStep(10) });

    expect(world.entities.get(id, "position")).toEqual([10, 0]);
  });

  it("ignores entities without a destination or speed", () => {
    const world = new World();
    const noDestination = world.entities.spawn({
      position: [1, 1],
      speed: 5,
    });
    const noSpeed = world.entities.spawn({
      position: [1, 1],
      destination: [9, 9],
    });

    selfMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(noDestination, "position")).toEqual([1, 1]);
    expect(world.entities.get(noSpeed, "position")).toEqual([1, 1]);
  });
});
