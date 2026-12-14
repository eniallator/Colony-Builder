import {
  createItem,
  createRobot,
  FACINGS,
  facingToVec,
  itemTypes,
  World,
  type Pos,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import type { State } from "../state.ts";
import { facingSystem } from "./facing.ts";

describe("facingSystem", () => {
  const here: Pos = [5, 5];

  /** A world, with a way to run a tick of the system on it. */
  const setup = () => {
    const world = new World({ trackChanges: true });
    const lastPositions: State["lastPositions"] = new Map();
    const tick = () => {
      facingSystem({
        world,
        time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
        players: new Map(),
        lastPositions,
      });
      return world.entities.flushDirtyEntities();
    };
    return { world, lastPositions, tick };
  };

  /** A robot which has been seen standing at `here`. */
  const seen = () => {
    const context = setup();
    const id = createRobot(context.world, here);
    context.tick();
    const moveBy = (delta: Pos) => {
      const position = context.world.entities.get(id, "position");
      context.world.entities.add(id, "position", vector.add(position, delta));
      context.tick();
    };
    const facing = () => context.world.entities.get(id, "facing");
    return { ...context, id, moveBy, facing };
  };

  it.each(FACINGS)("faces %s after moving that way", dir => {
    const { moveBy, facing } = seen();

    moveBy(facingToVec[dir]);

    expect(facing()).toBe(dir);
  });

  it("measures each move from where the entity was last", () => {
    const { moveBy, facing } = seen();
    moveBy(vector.multiply(facingToVec.right, 3));

    // Still to the right of where it started.
    moveBy(facingToVec.left);

    expect(facing()).toBe("left");
  });

  it("keeps the facing of an entity which changed without moving", () => {
    const { world, id, moveBy, facing, tick } = seen();
    moveBy(facingToVec.left);

    world.entities.add(id, "inventory", { items: {} });
    tick();

    expect(facing()).toBe("left");
  });

  it("does not turn an entity which isn't dirty", () => {
    const { world, id, facing, tick } = seen();
    // Moved, then marked as unchanged.
    const position = world.entities.get(id, "position");
    world.entities.add(id, "position", vector.add(position, facingToVec.left));
    world.entities.flushDirtyEntities();

    expect(tick()).toEqual([]);
    expect(facing()).toBe("down");
  });

  it("leaves an entity it has not seen before as it is", () => {
    const { world, lastPositions, tick } = setup();
    const id = createRobot(world, here);

    tick();

    expect(world.entities.get(id, "facing")).toBe("down");
    expect(lastPositions.get(id)).toEqual(here);
  });

  it("remembers nothing of an entity which doesn't face any way", () => {
    const { world, lastPositions, tick } = setup();
    const id = createItem(world, { type: itemTypes[0], count: 1 }, here);

    tick();

    expect(world.entities.optGet(id, "facing")).toBeUndefined();
    expect(lastPositions.size).toBe(0);
  });

  it("forgets an entity which has gone", () => {
    const { world, id, lastPositions, tick } = seen();

    world.entities.despawn(id);
    tick();

    expect(lastPositions.size).toBe(0);
  });
});
