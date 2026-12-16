import {
  getDataConfig,
  itemTypes,
  place,
  placeableAt,
  World,
  type Placeable,
  type PlaceItem,
  type Pos,
} from "@colony-builder/shared";
import { taskContext } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { placeItemRunner } from "./place.ts";

// What placing does is not under test here, only when the runner asks for it.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  place: vi.fn(),
  placeableAt: vi.fn(),
}));

const { radius } = getDataConfig().placing;
const [itemType] = itemTypes;
const target: Pos = [5.5, 5.5];
const far: Pos = [0, 0];

// Costing more than one, so that holding too little is possible.
const placeable: Placeable = {
  ...([...getDataConfig().placing.placeables.values()][0] ??
    raise(new Error("Nothing can be placed"))),
  cost: 3,
};

beforeEach(() => {
  vi.mocked(placeableAt).mockReset().mockReturnValue(placeable);
  vi.mocked(place).mockReset();
});

const placing = (facing?: PlaceItem["facing"]): PlaceItem => ({
  type: "placeItem",
  itemType,
  target,
  ...(facing != null && { facing }),
});

/** An entity at `at`, holding `count` of the item to place. */
const placer = (at: Pos, count: number = placeable.cost) => {
  const world = new World();
  const id = world.entities.spawn({
    position: at,
    inventory: { items: { [itemType]: { count } } },
  });
  const held = () =>
    world.entities.get(id, "inventory").items[itemType]?.count ?? 0;
  return { world, id, held };
};

describe("placeItemRunner.validate", () => {
  const validate = (repeat: boolean) => {
    const { world, id } = placer(far);
    return placeItemRunner.validate({ world, id, task: placing(), repeat });
  };

  it("is allowed where the spot allows the item", () => {
    expect(validate(false)).toBe(true);
  });

  it("is refused where the spot refuses the item", () => {
    vi.mocked(placeableAt).mockReturnValue(null);

    expect(validate(false)).toBe(false);
  });

  it("is never queued again, having used up its spot", () => {
    expect(validate(true)).toBe(false);
  });
});

describe("placeItemRunner.run", () => {
  it("sends the entity to within the place radius of the target", () => {
    const { world, id, held } = placer(far);

    const result = placeItemRunner.run(taskContext(world, id, placing()));

    expect(result.done).toBe(false);
    const distance = vector.distTo(
      world.entities.get(id, "destination"),
      target
    );
    expect(distance).toBeCloseTo(radius, 2);
    expect(distance).toBeLessThan(radius);
    expect(place).not.toHaveBeenCalled();
    expect(held()).toBe(placeable.cost);
  });

  it("does not set a new destination while one is pending", () => {
    const { world, id } = placer(far);
    const pending: Pos = [1, 1];
    world.entities.add(id, "destination", pending);

    placeItemRunner.run(taskContext(world, id, placing()));

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("places from anywhere within the radius, using up the cost", () => {
    const { world, id, held } = placer(
      vector.sub(target, [radius, 0]),
      placeable.cost + 2
    );

    const result = placeItemRunner.run(taskContext(world, id, placing()));

    expect(result.done).toBe(true);
    expect(place).toHaveBeenCalledExactlyOnceWith(
      world,
      placeable,
      target,
      expect.anything()
    );
    expect(held()).toBe(2);
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it.each(["up", undefined] as const)(
    "places it facing %s, or to the right when none is asked",
    facing => {
      const { world, id } = placer(target);

      placeItemRunner.run(taskContext(world, id, placing(facing)));

      expect(place).toHaveBeenCalledExactlyOnceWith(
        world,
        placeable,
        target,
        facing ?? "right"
      );
    }
  );

  it("is done at once without an inventory", () => {
    const { world, id } = placer(target);
    world.entities.delete(id, "inventory");

    const result = placeItemRunner.run(taskContext(world, id, placing()));

    expect(result).toEqual({ done: true });
    expect(place).not.toHaveBeenCalled();
  });

  it("is done at once when none of the item is held", () => {
    const { world, id } = placer(far, 0);
    world.entities.add(id, "inventory", { items: {} });

    const result = placeItemRunner.run(taskContext(world, id, placing()));

    expect(result).toEqual({ done: true });
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
    expect(place).not.toHaveBeenCalled();
  });

  it("is done at once, using nothing, when too little is held", () => {
    const { world, id, held } = placer(target, placeable.cost - 1);

    const result = placeItemRunner.run(taskContext(world, id, placing()));

    expect(result).toEqual({ done: true });
    expect(held()).toBe(placeable.cost - 1);
    expect(place).not.toHaveBeenCalled();
  });

  it("is done at once, using nothing, when the spot refuses the item", () => {
    vi.mocked(placeableAt).mockReturnValue(null);
    const { world, id, held } = placer(target);

    const result = placeItemRunner.run(taskContext(world, id, placing()));

    expect(result).toEqual({ done: true });
    expect(held()).toBe(placeable.cost);
    expect(place).not.toHaveBeenCalled();
  });
});
