import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { facingToVec, type Facing } from "../../geometry/facing.ts";
import type { EntityId } from "../../world/entity/id.ts";
import { World } from "../../world/index.ts";
import { conveyorMovementSystem } from "./conveyor.ts";
import { timeStep } from "#test/time";

const FULL_REGION = defaultDataConfig.world.regionSideLength ** 2;

// A belt whose first tile is centred on `head`.
const addBelt = (
  world: World,
  head: [number, number],
  facing: Facing,
  length = FULL_REGION
) => {
  const tiles = length / defaultDataConfig.world.subRegionSideLength;
  const [x, y] = Vector.create(...head)
    .add(facingToVec[facing].copy().multiply((tiles - 1) / 2))
    .toArray();
  world.structures.addStructureAt(x, y, {
    type: "conveyor",
    data: { facing, length },
  });
};

// A belt along y = 1.5 that covers the whole of the first region's width.
const worldWithBelt = (facing: Facing = "right") => {
  const world = new World();
  addBelt(world, [0.5, 1.5], facing);
  return world;
};

const spawnConveyable = (world: World, position = Vector.create(1.5, 1.5)) =>
  world.entities.spawn({ position, conveyable: true });

describe("conveyorMovementSystem", () => {
  it.each<Facing>(["up", "down", "left", "right"])(
    "carries an entity %s along a belt facing that way",
    facing => {
      const starts: Record<Facing, [number, number]> = {
        right: [0.5, 8.5],
        left: [15.5, 8.5],
        down: [8.5, 0.5],
        up: [8.5, 15.5],
      };
      const [dx, dy] = facingToVec[facing].toArray();
      const world = new World();
      addBelt(world, starts[facing], facing);
      const id = spawnConveyable(world, Vector.create(8.5, 8.5));

      conveyorMovementSystem({ world, time: timeStep(0.5) });

      expect(world.entities.get(id, "position").toArray()).toEqual([
        8.5 + dx * 0.5 * defaultDataConfig.conveyor.speed,
        8.5 + dy * 0.5 * defaultDataConfig.conveyor.speed,
      ]);
    }
  );

  it("leaves an entity that is off the belt where it is", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(world, Vector.create(1.5, 5.5));

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position").toArray()).toEqual([1.5, 5.5]);
  });

  it("leaves an entity past the end of the belt where it is", () => {
    const world = new World();
    addBelt(
      world,
      [0.5, 1.5],
      "right",
      4 * defaultDataConfig.world.regionSideLength
    );
    const id = spawnConveyable(world, Vector.create(4.5, 1.5));

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position").toArray()).toEqual([4.5, 1.5]);
  });

  it("leaves an entity in an unloaded world where it is", () => {
    const world = new World();
    const id = spawnConveyable(world);

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position").toArray()).toEqual([1.5, 1.5]);
  });

  it("keeps an entity on the belt's own centre line, wherever that is", () => {
    const world = new World();
    addBelt(world, [0.5, 3.25], "right");
    const id = spawnConveyable(world, Vector.create(1.5, 3.25));

    conveyorMovementSystem({ world, time: timeStep(0.5) });

    expect(world.entities.get(id, "position").toArray()).toEqual([
      1.5 + 0.5 * defaultDataConfig.conveyor.speed,
      3.25,
    ]);
  });

  it("carries an entity from one belt segment into the next region's", () => {
    const world = new World();
    addBelt(
      world,
      [14.5, 1.5],
      "right",
      2 * defaultDataConfig.world.regionSideLength
    );
    addBelt(
      world,
      [16.5, 1.5],
      "right",
      2 * defaultDataConfig.world.regionSideLength
    );
    const id = spawnConveyable(world, Vector.create(15.5, 1.5));

    conveyorMovementSystem({ world, time: timeStep(0.5) });
    conveyorMovementSystem({ world, time: timeStep(0.5) });

    expect(world.entities.get(id, "position").x()).toBe(
      15.5 + 2 * 0.5 * defaultDataConfig.conveyor.speed
    );
  });

  it("snaps an entity within the threshold onto the centre line at full speed", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(
      world,
      Vector.create(
        1.5,
        1.5 + defaultDataConfig.conveyor.centerSnapDistance * 0.9
      )
    );

    conveyorMovementSystem({ world, time: timeStep(0.5) });

    const [x, y] = world.entities.get(id, "position").toArray();
    expect(y).toBeCloseTo(1.5, 10);
    expect(x).toBeCloseTo(1.5 + 0.5 * defaultDataConfig.conveyor.speed, 10);
  });

  it("snaps from either side of the centre line", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(
      world,
      Vector.create(
        1.5,
        1.5 - defaultDataConfig.conveyor.centerSnapDistance * 0.9
      )
    );

    conveyorMovementSystem({ world, time: timeStep(0.5) });

    expect(world.entities.get(id, "position").y()).toBeCloseTo(1.5, 10);
  });

  it("eases an entity beyond the threshold towards the centre line without snapping", () => {
    const world = worldWithBelt();
    const startY = 1.5 + defaultDataConfig.conveyor.centerSnapDistance * 3;
    const id = spawnConveyable(world, Vector.create(1.5, startY));

    conveyorMovementSystem({ world, time: timeStep(0.05) });

    const y = world.entities.get(id, "position").y();
    expect(y).toBeLessThan(startY);
    expect(y).toBeGreaterThan(1.5);
  });

  it("brings an off-centre entity up to full belt speed", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(world, Vector.create(1.5, 1.5 + 0.4));
    const dt = 0.05;

    // Run until it has had time to settle, then measure one more tick.
    for (let tick = 0; tick < 100; tick++)
      conveyorMovementSystem({ world, time: timeStep(dt) });
    const before = world.entities.get(id, "position").x();
    conveyorMovementSystem({ world, time: timeStep(dt) });

    const speed = (world.entities.get(id, "position").x() - before) / dt;
    expect(speed).toBeCloseTo(defaultDataConfig.conveyor.speed, 10);
  });

  it("never slows an entity as it turns onto a belt at a right angle", () => {
    const world = new World();
    // A belt going right, and one going down that it runs on to.
    addBelt(
      world,
      [2.5, 2.5],
      "right",
      3 * defaultDataConfig.world.regionSideLength
    );
    addBelt(
      world,
      [5.5, 2.5],
      "down",
      3 * defaultDataConfig.world.regionSideLength
    );
    const id = spawnConveyable(world, Vector.create(4.5, 2.5));
    const dt = 0.05;

    const speeds: number[] = [];
    for (let tick = 0; tick < 20; tick++) {
      const before = world.entities.get(id, "position").copy();
      conveyorMovementSystem({ world, time: timeStep(dt) });
      speeds.push(world.entities.get(id, "position").distTo(before) / dt);
    }

    // It did turn on to the second belt, and was never slower than a belt moves.
    expect(world.entities.get(id, "position").y()).toBeGreaterThan(2.5);
    for (const speed of speeds) {
      expect(speed).toBeGreaterThanOrEqual(
        defaultDataConfig.conveyor.speed - 1e-9
      );
    }
  });

  it("curves on to a belt along a circle half a tile in radius", () => {
    const world = new World();
    addBelt(
      world,
      [5.5, 2.5],
      "down",
      3 * defaultDataConfig.world.regionSideLength
    );
    // Half a tile off the belt's centre line, heading straight at it.
    const start = Vector.create(5, 2.5);
    const id = spawnConveyable(world, start.copy());
    // The centre of the circle, which meets the centre line side-on.
    const centre = start.copy().add(Vector.create(0, 0.5));

    let tracked = 0;
    for (let tick = 0; tick < 200; tick++) {
      conveyorMovementSystem({ world, time: timeStep(0.005) });
      const position = world.entities.get(id, "position");
      // Close enough to the line, it snaps on to it.
      if (
        Math.abs(position.x() - 5.5) <=
        defaultDataConfig.conveyor.centerSnapDistance
      )
        break;

      expect(position.distTo(centre)).toBeCloseTo(0.5, 1);
      tracked++;
    }

    expect(tracked).toBeGreaterThan(10);
  });

  it("ignores entities that are not conveyable", () => {
    const world = worldWithBelt();
    const id = world.entities.spawn({ position: Vector.create(1.5, 1.5) });

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position").toArray()).toEqual([1.5, 1.5]);
  });
});

describe("conveyorMovementSystem with one thing in front of another", () => {
  const { spacing, speed } = defaultDataConfig.conveyor;
  const bounds = defaultDataConfig.entities.bounds.item;
  const dt = 0.05;
  const step = dt * speed;

  const spawnAt = (world: World, x: number, conveyable = true) =>
    world.entities.spawn({
      position: Vector.create(x, 1.5),
      bounds,
      ...(conveyable && { conveyable: true }),
    });
  const xOf = (world: World, id: EntityId) =>
    world.entities.get(id, "position").x();
  const run = (world: World) => {
    conveyorMovementSystem({ world, time: timeStep(dt) });
  };

  /** A belt which ends at x = 4, with something stopped just past it. */
  const blockedEnd = () => {
    const world = new World();
    addBelt(
      world,
      [0.5, 1.5],
      "right",
      4 * defaultDataConfig.world.subRegionSideLength
    );
    return { world, stopped: spawnAt(world, 4.05) };
  };

  it("waits rather than come too close to it", () => {
    const { world, stopped } = blockedEnd();
    const start = xOf(world, stopped) - spacing - step / 2;
    const id = spawnAt(world, start);

    run(world);

    expect(xOf(world, id)).toBe(start);
  });

  it("moves while there is still room", () => {
    const { world, stopped } = blockedEnd();
    const start = xOf(world, stopped) - spacing - 2 * step;
    const id = spawnAt(world, start);

    run(world);

    expect(xOf(world, id)).toBeCloseTo(start + step);
  });

  it("queues up behind it, spaced out", () => {
    const { world, stopped } = blockedEnd();
    const second = spawnAt(world, 2);
    const third = spawnAt(world, 0.5);

    for (let tick = 0; tick < 100; tick++) run(world);

    expect(xOf(world, stopped) - xOf(world, second)).toBeGreaterThanOrEqual(
      spacing
    );
    expect(xOf(world, second) - xOf(world, third)).toBeGreaterThanOrEqual(
      spacing
    );
    expect(xOf(world, second) - xOf(world, third)).toBeLessThan(spacing + step);
  });

  it("pays no attention to what is behind, or can't be carried", () => {
    const world = worldWithBelt();
    const id = spawnAt(world, 2);
    spawnAt(world, 2 - spacing / 2);
    spawnAt(world, 2 + spacing / 2, false);

    run(world);

    expect(xOf(world, id)).toBeCloseTo(2 + step);
  });

  it("holds the newer of two in the same spot, whichever is seen first", () => {
    const world = worldWithBelt();
    const older = spawnAt(world, 2);
    const newer = spawnAt(world, 2);
    // Added again, so the older one is looked at last.
    world.entities.delete(older, "conveyable");
    world.entities.add(older, "conveyable", true);

    run(world);

    expect(xOf(world, newer)).toBe(2);
    expect(xOf(world, older)).toBeCloseTo(2 + step);
  });

  it("moves the older of two in the same spot first", () => {
    const world = worldWithBelt();
    const older = spawnAt(world, 2);
    const newer = spawnAt(world, 2);

    run(world);

    expect(xOf(world, older)).toBeCloseTo(2 + step);
    expect(xOf(world, newer)).toBe(2);
  });
});
