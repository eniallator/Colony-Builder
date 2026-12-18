import {
  buildableAt,
  buildingTypes,
  getDataConfig,
  itemTypes,
  materialsOf,
  place,
  placeableAt,
  placeBuilding,
  World,
  type EntityId,
  type Placeable,
  type PlaceBuilding,
  type PlaceItem,
  type Pos,
} from "@colony-builder/shared";
import { taskContext } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { placeBuildingRunner, placeItemRunner } from "./place.ts";

// What placing does is not under test here, only when the runner asks for it.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  place: vi.fn(),
  placeableAt: vi.fn(),
  placeBuilding: vi.fn(),
  buildableAt: vi.fn(),
  materialsOf: vi.fn(),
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
  vi.mocked(buildableAt).mockReset().mockReturnValue(true);
  vi.mocked(placeBuilding).mockReset();
  vi.mocked(materialsOf)
    .mockReset()
    .mockReturnValue([{ type: material, count: needed }]);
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

// A building takes the tool to build, which isn't used up, and its materials.
const { tool } = getDataConfig().placing;
const material =
  itemTypes.find(type => type !== tool) ??
  raise(new Error("Only one item type"));
const needed = 2;
const [building] = buildingTypes;

const buildingTask = (facing?: PlaceBuilding["facing"]): PlaceBuilding => ({
  type: "placeBuilding",
  building,
  target,
  ...(facing != null && { facing }),
});

interface Builder {
  world: World;
  id: EntityId;
}

/** An entity at `at`, holding `tools` of the tool and `count` of the material. */
const builder = (at: Pos, { tools = 1, count = needed } = {}): Builder => {
  const world = new World();
  const id = world.entities.spawn({
    position: at,
    inventory: {
      items: {
        ...(tools > 0 && { [tool]: { count: tools } }),
        ...(count > 0 && { [material]: { count } }),
      },
    },
  });
  return { world, id };
};

describe("placeBuildingRunner.validate", () => {
  const validate = (repeat: boolean) => {
    const { world, id } = builder(far);
    return placeBuildingRunner.validate({
      world,
      id,
      task: buildingTask(),
      repeat,
    });
  };

  it("is allowed where the spot allows the building", () => {
    expect(validate(false)).toBe(true);
    expect(buildableAt).toHaveBeenCalledWith(
      expect.anything(),
      building,
      target
    );
  });

  it("is refused where the spot refuses the building", () => {
    vi.mocked(buildableAt).mockReturnValue(false);

    expect(validate(false)).toBe(false);
  });

  it("is never queued again, having used up its spot", () => {
    expect(validate(true)).toBe(false);
  });
});

describe("placeBuildingRunner.run", () => {
  const run = ({ world, id }: Builder, task = buildingTask()) =>
    placeBuildingRunner.run(taskContext(world, id, task));

  it("sends the entity to within the place radius of the target", () => {
    const { world, id } = builder(far);

    const result = run({ world, id });

    expect(result.done).toBe(false);
    expect(
      vector.distTo(world.entities.get(id, "destination"), target)
    ).toBeLessThan(radius);
    expect(placeBuilding).not.toHaveBeenCalled();
  });

  it.each(["up", undefined] as const)(
    "puts a site there facing %s, or to the right when none is asked, giving it the materials",
    facing => {
      const { world, id } = builder(target);

      const result = run({ world, id }, buildingTask(facing));

      expect(result).toEqual({ done: true });
      expect(placeBuilding).toHaveBeenCalledExactlyOnceWith(
        world,
        building,
        target,
        facing ?? "right",
        world.entities.get(id, "inventory")
      );
    }
  );

  it("does not use up the tool", () => {
    const { world, id } = builder(target);

    run({ world, id });

    expect(world.entities.get(id, "inventory").items[tool]?.count).toBe(1);
  });

  it.each([
    ["the tool", { tools: 0 }],
    ["a material", { count: 0 }],
    ["enough of a material", { count: needed - 1 }],
  ])("is done at once, building nothing, without %s", (_case, held) => {
    const result = run(builder(target, held));

    expect(result).toEqual({ done: true });
    expect(placeBuilding).not.toHaveBeenCalled();
  });

  it("is done at once, building nothing, without an inventory", () => {
    const { world, id } = builder(target);
    world.entities.delete(id, "inventory");

    const result = run({ world, id });

    expect(result).toEqual({ done: true });
    expect(placeBuilding).not.toHaveBeenCalled();
  });

  it("is done at once, building nothing, once the spot refuses the building", () => {
    vi.mocked(buildableAt).mockReturnValue(false);

    const result = run(builder(target));

    expect(result).toEqual({ done: true });
    expect(placeBuilding).not.toHaveBeenCalled();
  });
});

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
