import {
  createItem,
  createRobot,
  FACINGS,
  facingToVec,
  itemTypes,
  World,
} from "@colony-builder/shared";
import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import type { State } from "../state.ts";
import { facingSystem } from "./facing.ts";

describe("facingSystem", () => {
  const here = Vector.create(5, 5);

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
    const id = createRobot(context.world, here.copy());
    context.tick();
    const moveBy = (delta: Vector<2>) => {
      const position = context.world.entities.get(id, "position");
      context.world.entities.add(id, "position", position.copy().add(delta));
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
    moveBy(facingToVec.right.copy().multiply(3));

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
    // Moved without being marked as changed.
    world.entities.get(id, "position").add(facingToVec.left);

    expect(tick()).toEqual([]);
    expect(facing()).toBe("down");
  });

  it("leaves an entity it has not seen before as it is", () => {
    const { world, lastPositions, tick } = setup();
    const id = createRobot(world, here.copy());

    tick();

    expect(world.entities.get(id, "facing")).toBe("down");
    expect(lastPositions.get(id)).toEqual(here);
  });

  it("remembers nothing of an entity which doesn't face any way", () => {
    const { world, lastPositions, tick } = setup();
    const id = createItem(world, { type: itemTypes[0], count: 1 }, here.copy());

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
