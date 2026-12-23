import { facingOf, World, type Pos } from "@colony-builder/shared";
import { timeStep } from "@colony-builder/shared/testing";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { State } from "../state.ts";
import { facingSystem } from "./facing.ts";

// Which way a move faces is not under test here.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  facingOf: vi.fn(),
}));

describe("facingSystem", () => {
  const here: Pos = [5, 5];
  const facings = ["left", "up"] as const;
  const [turned, initial] = facings;

  beforeEach(() => {
    vi.mocked(facingOf).mockReset().mockReturnValue(turned);
  });

  // A world, with a way to run a tick of the system on it.
  const setup = () => {
    const world = new World({ trackChanges: true });
    const lastPositions: State["lastPositions"] = new Map();
    const tick = () => {
      facingSystem({
        world,
        time: timeStep(0),
        players: new Map(),
        lastPositions,
      });
      return [...world.entities.flushDirtyEntities().keys()];
    };
    return { world, lastPositions, tick };
  };

  // An entity which has been seen standing at `here`.
  const seen = () => {
    const context = setup();
    const id = context.world.entities.spawn({
      position: here,
      facing: initial,
    });
    context.tick();
    const moveBy = (delta: Pos) => {
      const position = context.world.entities.get(id, "position");
      context.world.entities.add(id, "position", vector.add(position, delta));
      context.tick();
    };
    const facing = () => context.world.entities.get(id, "facing");
    return { ...context, id, moveBy, facing };
  };

  it("turns an entity to face the way its move gives", () => {
    const { moveBy, facing } = seen();

    moveBy([1, 0]);

    expect(facingOf).toHaveBeenCalledWith([1, 0]);
    expect(facing()).toBe(turned);
  });

  it("measures each move from where the entity was last", () => {
    const { moveBy } = seen();
    moveBy([3, 0]);

    moveBy([-1, 0]);

    expect(facingOf).toHaveBeenLastCalledWith([-1, 0]);
  });

  it("keeps the facing of an entity when its move gives none", () => {
    vi.mocked(facingOf).mockReturnValue(undefined);
    const { moveBy, facing } = seen();

    moveBy([1, 0]);

    expect(facing()).toBe(initial);
  });

  it("keeps the facing of an entity which changed without moving", () => {
    vi.mocked(facingOf).mockReturnValue(undefined);
    const { world, id, facing, tick } = seen();

    world.entities.add(id, "inventory", { items: {} });
    tick();

    expect(facingOf).toHaveBeenLastCalledWith([0, 0]);
    expect(facing()).toBe(initial);
  });

  it("does not turn an entity which isn't dirty", () => {
    const { world, id, facing, tick } = seen();
    vi.mocked(facingOf).mockClear();
    // Moved, then marked as unchanged.
    world.entities.add(id, "position", vector.add(here, [1, 0]));
    world.entities.flushDirtyEntities();

    expect(tick()).toEqual([]);
    expect(facingOf).not.toHaveBeenCalled();
    expect(facing()).toBe(initial);
  });

  it("leaves an entity it has not seen before as it is", () => {
    const { world, lastPositions, tick } = setup();
    const id = world.entities.spawn({ position: here, facing: initial });

    tick();

    expect(world.entities.get(id, "facing")).toBe(initial);
    expect(lastPositions.get(id)).toEqual(here);
    expect(facingOf).not.toHaveBeenCalled();
  });

  it("remembers nothing of an entity which doesn't face any way", () => {
    const { world, lastPositions, tick } = setup();
    const id = world.entities.spawn({ position: here });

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
