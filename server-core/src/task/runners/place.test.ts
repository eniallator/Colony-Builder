import {
  canAfford,
  getDataConfig,
  place,
  placementAt,
  World,
  type Place,
  type Placement,
  type Pos,
} from "@colony-builder/shared";
import { taskContext } from "@colony-builder/shared/testing";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { placeRunner } from "./place.ts";

// What placing does is not under test here, only when the runner asks for it.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  canAfford: vi.fn(),
  place: vi.fn(),
  placementAt: vi.fn(),
}));

const { radius } = getDataConfig().placing;
const target: Pos = [5.5, 5.5];
const end: Pos = [8.5, 5.5];
const far: Pos = [0, 0];

const placement: Placement = {
  kind: { domain: "entity", type: "robot" },
  position: target,
  needs: [],
};

beforeEach(() => {
  vi.mocked(placementAt).mockReset().mockReturnValue(placement);
  vi.mocked(canAfford).mockReset().mockReturnValue(true);
  vi.mocked(place).mockReset();
});

const placing = (facing?: Place["facing"], runEnd?: Pos): Place => ({
  type: "place",
  kind: placement.kind,
  target,
  ...(runEnd != null && { end: runEnd }),
  ...(facing != null && { facing }),
});

// An entity at `at`, with an inventory.
const placer = (at: Pos) => {
  const world = new World();
  const id = world.entities.spawn({ position: at, inventory: { items: {} } });
  return { world, id };
};

describe("placeRunner.validate", () => {
  const validate = (repeat: boolean, runEnd?: Pos) => {
    const { world, id } = placer(far);
    const allowed = placeRunner.validate({
      world,
      id,
      task: placing(undefined, runEnd),
      repeat,
    });
    return { world, allowed };
  };

  it("is allowed where the spot allows what is placed", () => {
    const { world, allowed } = validate(false, end);

    expect(allowed).toBe(true);
    expect(placementAt).toHaveBeenCalledWith(
      world,
      placement.kind,
      target,
      end
    );
  });

  it("is refused where the spot refuses what is placed", () => {
    vi.mocked(placementAt).mockReturnValue(null);

    expect(validate(false).allowed).toBe(false);
  });

  it("is never queued again, having used up its spot", () => {
    expect(validate(true).allowed).toBe(false);
  });
});

describe("placeRunner.run", () => {
  it("sends the entity to within the place radius of the target", () => {
    const { world, id } = placer(far);

    const result = placeRunner.run(taskContext(world, id, placing()));

    expect(result.done).toBe(false);
    const distance = vector.distTo(
      world.entities.get(id, "destination"),
      target
    );
    expect(distance).toBeCloseTo(radius, 2);
    expect(distance).toBeLessThan(radius);
    expect(place).not.toHaveBeenCalled();
  });

  it("does not set a new destination while one is pending", () => {
    const { world, id } = placer(far);
    const pending: Pos = [1, 1];
    world.entities.add(id, "destination", pending);

    placeRunner.run(taskContext(world, id, placing()));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("places from anywhere within the radius, out of what the entity holds", () => {
    const { world, id } = placer(vector.sub(target, [radius, 0]));

    const result = placeRunner.run(taskContext(world, id, placing()));

    expect(result.done).toBe(true);
    expect(place).toHaveBeenCalledExactlyOnceWith(
      world,
      placement,
      expect.anything(),
      world.entities.get(id, "inventory")
    );
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it.each(["up", undefined] as const)(
    "places it facing %s, or to the right when none is asked",
    facing => {
      const { world, id } = placer(target);

      placeRunner.run(taskContext(world, id, placing(facing)));

      expect(place).toHaveBeenCalledExactlyOnceWith(
        world,
        placement,
        facing ?? "right",
        expect.anything()
      );
    }
  );

  it("asks for what is placed from where it starts to where it ends", () => {
    const { world, id } = placer(target);

    placeRunner.run(taskContext(world, id, placing(undefined, end)));

    expect(placementAt).toHaveBeenCalledWith(
      world,
      placement.kind,
      target,
      end
    );
  });

  it("is done at once without an inventory", () => {
    const { world, id } = placer(target);
    world.entities.delete(id, "inventory");

    const result = placeRunner.run(taskContext(world, id, placing()));

    expect(result).toEqual({ done: true });
    expect(place).not.toHaveBeenCalled();
  });

  it("is done at once, placing nothing, when what it takes isn't held", () => {
    vi.mocked(canAfford).mockReturnValue(false);
    const { world, id } = placer(far);

    const result = placeRunner.run(taskContext(world, id, placing()));

    expect(result).toEqual({ done: true });
    expect(canAfford).toHaveBeenCalledWith(
      world.entities.get(id, "inventory").items,
      placement.needs
    );
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
    expect(place).not.toHaveBeenCalled();
  });

  it("is done at once, placing nothing, when the spot refuses it", () => {
    vi.mocked(placementAt).mockReturnValue(null);
    const { world, id } = placer(target);

    const result = placeRunner.run(taskContext(world, id, placing()));

    expect(result).toEqual({ done: true });
    expect(place).not.toHaveBeenCalled();
  });
});
