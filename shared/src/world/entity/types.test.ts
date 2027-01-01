import { describe, expect, it } from "vitest";

import { itemTypes } from "../../item/types.ts";
import { unsafeTaskId } from "../../task/types.ts";
import {
  allEntityTypes,
  encComponents,
  encEntityId,
  encEntityOp,
  encEntityType,
  unsafeEntityId,
  type EntityOp,
} from "./types.ts";
import { entityComponents } from "#test/entity";

const [heldItem] = itemTypes;

const player = entityComponents({
  type: "player",
  position: [1.5, -2.25],
  facing: "left",
  destination: [4, 8],
  inventory: { items: { [heldItem]: { count: 5 } } },
});

const robot = entityComponents({
  type: "robot",
  position: [2, 3],
  facing: "up",
  inventory: { items: {} },
  taskList: {
    tasks: new Map([
      [unsafeTaskId(0), { type: "dropInventory", target: [3, 4] }],
      [unsafeTaskId(1), { type: "dropInventory", target: [-1, 2] }],
    ]),
    nextId: unsafeTaskId(2),
    mode: "loop",
  },
});

const item = entityComponents({
  type: "item",
  canPickup: true,
  pickupDenied: unsafeEntityId(1),
  conveyable: true,
});

describe("encEntityId", () => {
  it("accepts non-negative integers", () => {
    expect(encEntityId.guard(0)).toBe(true);
    expect(encEntityId.guard(12)).toBe(true);
  });

  it("rejects negatives, fractions, non-finite values and non-numbers", () => {
    expect(encEntityId.guard(-1)).toBe(false);
    expect(encEntityId.guard(1.5)).toBe(false);
    expect(encEntityId.guard(Infinity)).toBe(false);
    expect(encEntityId.guard("1")).toBe(false);
  });

  it("round-trips through four bytes", () => {
    const id = unsafeEntityId(7e4);

    expect(encEntityId.encode(id)).toHaveLength(4);
    expect(encEntityId.decode(encEntityId.encode(id))).toBe(7e4);
  });
});

describe("encEntityType", () => {
  it("lists every entity type", () => {
    expect(allEntityTypes.toSorted()).toEqual([
      "blacksmith",
      "carpenter",
      "farm",
      "item",
      "loom",
      "machinist",
      "pile",
      "player",
      "robot",
      "site",
      "smeltery",
    ]);
  });

  it.each(allEntityTypes)("round-trips %s", type => {
    expect(encEntityType.decode(encEntityType.encode(type))).toBe(type);
  });
});

describe("encComponents", () => {
  it("round-trips an entity with every field", () => {
    expect(encComponents.decode(encComponents.encode(player))).toEqual(player);
  });

  it("round-trips a robot with a task list", () => {
    expect(encComponents.decode(encComponents.encode(robot))).toEqual(robot);
  });

  it("round-trips an entity without its optional fields", () => {
    expect(encComponents.decode(encComponents.encode(item))).toEqual(item);
  });

  it("round-trips a building with its ports", () => {
    const building = entityComponents({
      type: "carpenter",
      position: [4, 6],
      ports: {
        inputs: [{ tile: [0, 1], side: "left" }],
        output: { tile: [1, 0], side: "up" },
      },
    });

    expect(encComponents.decode(encComponents.encode(building))).toEqual(
      building
    );
  });

  it("rejects non-finite numbers when decoding", () => {
    const nan = encComponents.encode({
      ...item,
      position: [Number.NaN, 0],
    });
    const infinite = encComponents.encode({
      ...item,
      position: [Infinity, 0],
    });

    expect(encComponents.decode(nan)).toBeUndefined();
    expect(encComponents.decode(infinite)).toBeUndefined();
  });

  it("round-trips an empty inventory", () => {
    const empty = { ...item, inventory: { items: {} } };

    expect(encComponents.decode(encComponents.encode(empty))).toEqual(empty);
  });

  it("rejects an unknown item id or a negative item count", () => {
    const withItem = (id: string, count: number) => ({
      ...item,
      inventory: { items: { [id]: { count } } },
    });

    expect(encComponents.guard(withItem("not an item id", 1))).toBe(false);
    expect(encComponents.guard(withItem(heldItem, -1))).toBe(false);
    expect(encComponents.guard(withItem(heldItem, 1.5))).toBe(false);
  });

  it("rejects an unknown entity type", () => {
    expect(encComponents.guard({ ...item, type: "not an entity type" })).toBe(
      false
    );
  });
});

describe("encEntityOp", () => {
  it.each<EntityOp>([
    { type: "create", components: player },
    {
      type: "update",
      set: { position: [1, 2], facing: "down" },
      unset: new Set(["destination", "taskList"]),
    },
    { type: "update", set: {}, unset: new Set() },
  ])("round-trips a $type entity", op => {
    expect(encEntityOp.decode(encEntityOp.encode(op))).toEqual(op);
  });

  it("rejects an unset name which is not a component", () => {
    expect(
      encEntityOp.guard({
        type: "update",
        set: {},
        unset: new Set(["not a component"]),
      })
    ).toBe(false);
  });
});
