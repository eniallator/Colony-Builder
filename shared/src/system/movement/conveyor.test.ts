import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../../config/index.ts";
import { facingToVec, type Facing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import type { EntityId } from "../../world/entity/id.ts";
import { World } from "../../world/index.ts";
import { conveyorMovementSystem } from "./conveyor.ts";
import { timeStep } from "#test/time";

const FULL_REGION = defaultWorldConfig.world.regionSideLength ** 2;

// A belt whose first tile is centred on `head`.
const addBelt = (
  world: World,
  head: Pos,
  facing: Facing,
  length = FULL_REGION
) => {
  const tiles = length / defaultWorldConfig.world.subTileSideLength;
  const centre = pipe(
    facingToVec[facing],
    vector.multiply((tiles - 1) / 2),
    vector.add(head)
  );
  world.structures.addStructureAt(centre, {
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

const spawnConveyable = (world: World, position: Pos = [1.5, 1.5]) =>
  world.entities.spawn({ position, conveyable: true });

describe("conveyorMovementSystem", () => {
  it.each<Facing>(["up", "down", "left", "right"])(
    "carries an entity %s along a belt facing that way",
    facing => {
      const starts: Record<Facing, Pos> = {
        right: [0.5, 8.5],
        left: [15.5, 8.5],
        down: [8.5, 0.5],
        up: [8.5, 15.5],
      };
      const start: Pos = [8.5, 8.5];
      const world = new World();
      addBelt(world, starts[facing], facing);
      const id = spawnConveyable(world, start);

      conveyorMovementSystem({ world, time: timeStep(0.5) });

      expect(world.entities.get(id, "position")).toEqual(
        pipe(
          facingToVec[facing],
          vector.multiply(0.5 * defaultWorldConfig.conveyor.speed),
          vector.add(start)
        )
      );
    }
  );

  it("leaves an entity that is off the belt where it is", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(world, [1.5, 5.5]);

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([1.5, 5.5]);
  });

  it("leaves an entity past the end of the belt where it is", () => {
    const world = new World();
    addBelt(
      world,
      [0.5, 1.5],
      "right",
      4 * defaultWorldConfig.world.regionSideLength
    );
    const id = spawnConveyable(world, [4.5, 1.5]);

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([4.5, 1.5]);
  });

  it("leaves an entity in an unloaded world where it is", () => {
    const world = new World();
    const id = spawnConveyable(world);

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([1.5, 1.5]);
  });

  it("keeps an entity on the belt's own centre line, wherever that is", () => {
    const world = new World();
    addBelt(world, [0.5, 3.25], "right");
    const id = spawnConveyable(world, [1.5, 3.25]);

    conveyorMovementSystem({ world, time: timeStep(0.5) });

    expect(world.entities.get(id, "position")).toEqual([
      1.5 + 0.5 * defaultWorldConfig.conveyor.speed,
      3.25,
    ]);
  });

  it("leaves where it is what isn't simulated", () => {
    const world = new World();
    addBelt(world, [1.5, 1.5], "right");
    const id = spawnConveyable(world, [1.5, 1.5]);
    world.simulateAround([], 1);

    conveyorMovementSystem({ world, time: timeStep(0.5) });

    expect(world.entities.get(id, "position")).toEqual([1.5, 1.5]);
  });

  it("carries an entity from one belt segment into the next region's", () => {
    const world = new World();
    addBelt(
      world,
      [14.5, 1.5],
      "right",
      2 * defaultWorldConfig.world.regionSideLength
    );
    addBelt(
      world,
      [16.5, 1.5],
      "right",
      2 * defaultWorldConfig.world.regionSideLength
    );
    const id = spawnConveyable(world, [15.5, 1.5]);

    conveyorMovementSystem({ world, time: timeStep(0.5) });
    conveyorMovementSystem({ world, time: timeStep(0.5) });

    expect(world.entities.get(id, "position")).toEqual([
      15.5 + 2 * 0.5 * defaultWorldConfig.conveyor.speed,
      1.5,
    ]);
  });

  it("snaps an entity within the threshold onto the centre line at full speed", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(world, [
      1.5,
      1.5 + defaultWorldConfig.conveyor.centerSnapDistance * 0.9,
    ]);

    conveyorMovementSystem({ world, time: timeStep(0.5) });

    const snapped: Pos = [1.5 + 0.5 * defaultWorldConfig.conveyor.speed, 1.5];
    expect(
      vector.distTo(world.entities.get(id, "position"), snapped)
    ).toBeCloseTo(0, 10);
  });

  it("snaps from either side of the centre line", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(world, [
      1.5,
      1.5 - defaultWorldConfig.conveyor.centerSnapDistance * 0.9,
    ]);

    conveyorMovementSystem({ world, time: timeStep(0.5) });

    expect(world.entities.get(id, "position")[1]).toBeCloseTo(1.5, 10);
  });

  it("eases an entity beyond the threshold towards the centre line without snapping", () => {
    const world = worldWithBelt();
    const startY = 1.5 + defaultWorldConfig.conveyor.centerSnapDistance * 3;
    const id = spawnConveyable(world, [1.5, startY]);

    conveyorMovementSystem({ world, time: timeStep(0.05) });

    const y = world.entities.get(id, "position")[1];
    expect(y).toBeLessThan(startY);
    expect(y).toBeGreaterThan(1.5);
  });

  it("brings an off-centre entity up to full belt speed", () => {
    const world = worldWithBelt();
    const id = spawnConveyable(world, [1.5, 1.5 + 0.4]);
    const dt = 0.05;

    // Run until it has had time to settle, then measure one more tick.
    for (let tick = 0; tick < 100; tick++)
      conveyorMovementSystem({ world, time: timeStep(dt) });
    const before = world.entities.get(id, "position");
    conveyorMovementSystem({ world, time: timeStep(dt) });

    const speed =
      vector.distTo(world.entities.get(id, "position"), before) / dt;
    expect(speed).toBeCloseTo(defaultWorldConfig.conveyor.speed, 10);
  });

  it("never slows an entity as it turns onto a belt at a right angle", () => {
    const world = new World();
    // A belt going right, and one going down that it runs on to.
    addBelt(
      world,
      [2.5, 2.5],
      "right",
      3 * defaultWorldConfig.world.regionSideLength
    );
    addBelt(
      world,
      [5.5, 2.5],
      "down",
      3 * defaultWorldConfig.world.regionSideLength
    );
    const id = spawnConveyable(world, [4.5, 2.5]);
    const dt = 0.05;

    const speeds: number[] = [];
    for (let tick = 0; tick < 20; tick++) {
      const before = world.entities.get(id, "position");
      conveyorMovementSystem({ world, time: timeStep(dt) });
      speeds.push(
        vector.distTo(world.entities.get(id, "position"), before) / dt
      );
    }

    // It did turn on to the second belt, and was never slower than a belt moves.
    expect(world.entities.get(id, "position")[1]).toBeGreaterThan(2.5);
    for (const speed of speeds) {
      expect(speed).toBeGreaterThanOrEqual(
        defaultWorldConfig.conveyor.speed - 1e-9
      );
    }
  });

  it("curves on to a belt along a circle half a tile in radius", () => {
    const world = new World();
    addBelt(
      world,
      [5.5, 2.5],
      "down",
      3 * defaultWorldConfig.world.regionSideLength
    );
    // Half a tile off the belt's centre line, heading straight at it.
    const start: Pos = [5, 2.5];
    const id = spawnConveyable(world, start);
    // The centre of the circle, which meets the centre line side-on.
    const centre = vector.add(start, [0, 0.5]);

    let tracked = 0;
    for (let tick = 0; tick < 200; tick++) {
      conveyorMovementSystem({ world, time: timeStep(0.005) });
      const position = world.entities.get(id, "position");
      // Close enough to the line, it snaps on to it.
      if (
        Math.abs(position[0] - 5.5) <=
        defaultWorldConfig.conveyor.centerSnapDistance
      )
        break;

      expect(vector.distTo(position, centre)).toBeCloseTo(0.5, 1);
      tracked++;
    }

    expect(tracked).toBeGreaterThan(10);
  });

  it("ignores entities that are not conveyable", () => {
    const world = worldWithBelt();
    const id = world.entities.spawn({ position: [1.5, 1.5] });

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([1.5, 1.5]);
  });

  it.each<[string, Pos]>([
    ["past its end", [2.7, 3.25]],
    ["above it", [1.5, 2.5]],
    ["below it", [1.5, 3.9]],
  ])(
    "leaves an entity %s, in a tile the belt covers, where it is",
    (_where, at) => {
      const world = new World();
      // Not a whole number of tiles long, and between the lines of the tiles.
      addBelt(
        world,
        [0.5, 3.25],
        "right",
        2.5 * defaultWorldConfig.world.subTileSideLength
      );
      const id = spawnConveyable(world, at);

      conveyorMovementSystem({ world, time: timeStep(1) });

      expect(world.entities.get(id, "position")).toEqual(at);
    }
  );

  it("leaves an entity where it is when what covers it is not a belt", () => {
    const world = new World();
    world.structures.addStructureAt([1.5, 1.5], { type: "tree" });
    const id = spawnConveyable(world, [1.5, 1.5]);

    conveyorMovementSystem({ world, time: timeStep(1) });

    expect(world.entities.get(id, "position")).toEqual([1.5, 1.5]);
  });
});

describe("conveyorMovementSystem with one thing in front of another", () => {
  const { spacing, speed } = defaultWorldConfig.conveyor;
  const bounds = defaultWorldConfig.entities.bounds.item;
  const dt = 0.05;
  const step = dt * speed;

  const spawnAt = (world: World, x: number, conveyable = true) =>
    world.entities.spawn({
      position: [x, 1.5],
      bounds,
      ...(conveyable && { conveyable: true }),
    });
  const xOf = (world: World, id: EntityId) =>
    world.entities.get(id, "position")[0];
  const run = (world: World) => {
    conveyorMovementSystem({ world, time: timeStep(dt) });
  };

  // A belt which ends at x = 4, with something stopped just past it.
  const blockedEnd = () => {
    const world = new World();
    addBelt(
      world,
      [0.5, 1.5],
      "right",
      4 * defaultWorldConfig.world.subTileSideLength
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

  it("moves the front of a queue first, so what is behind follows it closely", () => {
    const world = worldWithBelt();
    // The one behind is seen first, being the older.
    const behind = spawnAt(world, 2);
    const gap = spacing + step / 2;
    const front = spawnAt(world, 2 + gap);

    run(world);

    expect(xOf(world, front)).toBeCloseTo(2 + gap + step);
    expect(xOf(world, behind)).toBeCloseTo(2 + step);
  });

  it("waits for what is on the belt it runs on to", () => {
    const world = new World();
    const tiles = 4 * defaultWorldConfig.world.subTileSideLength;
    addBelt(world, [0.5, 1.5], "right", tiles);
    addBelt(world, [4.5, 1.5], "right", tiles);
    // On the second belt, with the first one's end too close behind it.
    const ahead = spawnAt(world, 4.2);
    const start = xOf(world, ahead) - (spacing - step);
    const behind = spawnAt(world, start);

    run(world);

    expect(xOf(world, behind)).toBe(start);
    expect(xOf(world, ahead)).toBeCloseTo(4.2 + step);
  });

  it("holds the newer of two in the same spot while the older is held", () => {
    const world = new World();
    addBelt(
      world,
      [0.5, 1.5],
      "right",
      4 * defaultWorldConfig.world.subTileSideLength
    );
    const older = spawnAt(world, 3.5);
    const newer = spawnAt(world, 3.5);
    // Stopped past the end of the belt, close enough to hold both.
    spawnAt(world, 4.05);

    run(world);

    expect(xOf(world, older)).toBe(3.5);
    expect(xOf(world, newer)).toBe(3.5);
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
