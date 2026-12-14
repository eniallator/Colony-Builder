import {
  getDataConfig,
  itemTypes,
  World,
  type Drop,
  type Inventory,
  type Pos,
} from "@colony-builder/shared";
import { droppedItems, entityParams } from "@colony-builder/shared/testing";
import { vector } from "vectyped/functional";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  approach,
  centreOf,
  collect,
  destinationFor,
  isInRange,
  rollDrop,
  tickTimer,
} from "./helpers.ts";

const { tasks } = getDataConfig();
const [itemType] = itemTypes;
const point: Pos = [10, 10];

afterEach(() => {
  vi.restoreAllMocks();
});

/** An entity at `at`, in a world of its own. */
const entityAt = (at: Pos) => {
  const world = new World();
  const id = world.entities.spawn({ position: at, inventory: { items: {} } });
  return { world, id, entity: entityParams(world, id) };
};

describe("rollDrop", () => {
  it("gives the constant count of a constant drop", () => {
    const drop: Drop = {
      type: itemType,
      count: { type: "constant", value: 3 },
    };

    expect(rollDrop(drop)).toEqual({ type: itemType, count: 3 });
  });

  it.each([
    [0, 2],
    [0.5, 6],
    [1, 10],
  ])("gives a count across the range for a roll of %s", (roll, count) => {
    vi.spyOn(Math, "random").mockReturnValue(roll);
    const drop: Drop = {
      type: itemType,
      count: { type: "range", min: 2, max: 10, exponent: 1 },
    };

    expect(rollDrop(drop)).toEqual({ type: itemType, count });
  });

  it("makes the smaller counts likelier with a larger exponent", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const rolled = (exponent: number) =>
      rollDrop({
        type: itemType,
        count: { type: "range", min: 0, max: 100, exponent },
      }).count;

    expect(rolled(3)).toBeLessThan(rolled(1));
  });
});

describe("centreOf", () => {
  it("is the middle of the tile", () => {
    expect(centreOf([3, 4])).toEqual([3.5, 4.5]);
  });
});

describe("isInRange", () => {
  it.each([
    ["inside the radius", tasks.radius / 2, true],
    ["on the edge of the radius", tasks.radius, true],
    ["outside the radius", tasks.radius * 2, false],
  ])("is decided for a point %s", (_name, distance, inRange) => {
    const { entity } = entityAt(vector.add(point, [distance, 0]));

    expect(isInRange(entity, point)).toBe(inRange);
  });

  it("uses the radius it is given", () => {
    const { entity } = entityAt(vector.add(point, [tasks.radius * 2, 0]));

    expect(isInRange(entity, point, tasks.radius * 3)).toBe(true);
  });
});

describe("destinationFor", () => {
  const from: Pos = [0, 0];

  it("is just within the radius of the point, on the way from the entity", () => {
    const { entity } = entityAt(from);

    const destination = destinationFor(entity, point);

    expect(vector.distTo(destination, point)).toBeCloseTo(tasks.radius, 2);
    expect(vector.distTo(destination, point)).toBeLessThan(tasks.radius);
    expect(vector.distTo(destination, from)).toBeLessThan(
      vector.distTo(point, from)
    );
  });

  it("uses the radius it is given", () => {
    const { entity } = entityAt(from);
    const radius = tasks.radius * 2;

    const destination = destinationFor(entity, point, radius);

    expect(vector.distTo(destination, point)).toBeCloseTo(radius, 2);
    expect(vector.distTo(destination, point)).toBeLessThan(radius);
  });
});

describe("approach", () => {
  it("is true, setting no destination, once in range", () => {
    const { world, id, entity } = entityAt(point);

    expect(approach(world, entity, point)).toBe(true);
    expect(world.entities.optGet(id, "destination")).toBeUndefined();
  });

  it("is false, setting a destination within range, out of range", () => {
    const { world, id, entity } = entityAt([0, 0]);

    expect(approach(world, entity, point)).toBe(false);
    expect(
      vector.distTo(world.entities.get(id, "destination"), point)
    ).toBeLessThan(tasks.radius);
  });

  it("keeps a destination which is already set", () => {
    const { world, id, entity } = entityAt([0, 0]);
    const pending: Pos = [1, 1];
    world.entities.add(id, "destination", pending);

    approach(world, entity, point);

    expect(world.entities.get(id, "destination")).toBe(pending);
  });

  it("uses the radius it is given", () => {
    const { world, entity } = entityAt(
      vector.add(point, [tasks.radius * 2, 0])
    );

    expect(approach(world, entity, point, tasks.radius * 3)).toBe(true);
  });
});

describe("tickTimer", () => {
  const duration = 5;

  it("starts the timer on the first tick in range, changing the task", () => {
    const task: { endsAt?: number } = {};

    const result = tickTimer(task, true, 2, duration);

    expect(result).toEqual({ done: false, changed: true });
    expect(task.endsAt).toBe(2 + duration);
  });

  it("changes nothing while the timer runs", () => {
    const task = { endsAt: 7 };

    const result = tickTimer(task, true, 4, duration);

    expect(result).toEqual({ done: false, changed: false });
    expect(task.endsAt).toBe(7);
  });

  it("is done once the timer is up", () => {
    const task = { endsAt: 7 };

    expect(tickTimer(task, true, 7, duration).done).toBe(true);
  });

  it("is done on the tick which starts it, with no duration", () => {
    const task: { endsAt?: number } = {};

    expect(tickTimer(task, true, 2, 0)).toEqual({ done: true, changed: true });
  });

  it("loses the progress made, out of range", () => {
    const task: { endsAt?: number } = { endsAt: 7 };

    const result = tickTimer(task, false, 4, duration);

    expect(result).toEqual({ done: false, changed: true });
    expect(task.endsAt).toBeUndefined();
  });

  it("changes nothing out of range, with no progress made", () => {
    const task: { endsAt?: number } = {};

    expect(tickTimer(task, false, 4, duration)).toEqual({
      done: false,
      changed: false,
    });
  });

  it("takes the default task duration when it is not given one", () => {
    const task: { endsAt?: number } = {};

    tickTimer(task, true, 1);

    expect(task.endsAt).toBe(1 + tasks.duration);
  });
});

describe("collect", () => {
  const fill = (into: Inventory) => {
    into.items[itemType] = { count: 2 };
  };

  it("fills the entity's inventory, dropping nothing", () => {
    const { world, id, entity } = entityAt(point);

    collect(entity, point, world, fill);

    expect(world.entities.get(id, "inventory")).toEqual({
      items: { [itemType]: { count: 2 } },
    });
    expect(droppedItems(world)).toEqual([]);
  });

  it("drops what it fills on the ground, for an entity with no inventory", () => {
    const { world, id } = entityAt(point);
    world.entities.delete(id, "inventory");

    collect(entityParams(world, id), point, world, fill);

    expect(world.entities.optGet(id, "inventory")).toBeUndefined();
    expect(droppedItems(world)).toEqual([
      { items: { [itemType]: { count: 2 } } },
    ]);
  });
});
