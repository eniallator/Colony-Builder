import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { itemTypes } from "../../item/types.ts";
import { World } from "../index.ts";
import { createItem } from "./item.ts";
import { createPile, pileAt } from "./pile.ts";

/** A point part way across a tile. */
const spot = Vector.create(20.75, 6.25);
const centre = Vector.create(20.5, 6.5);

describe("pileAt", () => {
  it.each([
    [20, 6],
    [20.9, 6.9],
  ])("finds the pile over a tile from %s, %s", (x, y) => {
    const world = new World();
    const id = createPile(world, centre.copy());

    expect(pileAt(world, Vector.create(x, y))).toBe(id);
  });

  it("finds no pile beside one, nor in whatever else lies there", () => {
    const world = new World();
    createPile(world, centre.copy().add([1, 0]));
    const [itemType] = itemTypes;
    createItem(world, { type: itemType, count: 1 }, centre.copy());
    world.structures.addStructureAt(...spot.toArray(), {
      type: "tree",
      data: undefined,
    });

    expect(pileAt(world, spot)).toBeUndefined();
  });
});

describe("createPile", () => {
  it("stands where it is put, holding nothing", () => {
    const world = new World();
    const id = createPile(world, centre.copy());

    expect(world.entities.get(id, "type")).toBe("pile");
    expect(world.entities.get(id, "position")).toEqual(centre);
    expect(world.entities.get(id, "inventory")).toEqual({});
  });

  it("stays put: nothing picks it up or carries it", () => {
    const world = new World();
    const id = createPile(world, spot);

    expect(world.entities.optGet(id, "canPickup")).toBeUndefined();
    expect(world.entities.optGet(id, "conveyable")).toBeUndefined();
  });

  it("leaves the position it is given alone", () => {
    const position = spot.copy();

    createPile(new World(), position);

    expect(position).toEqual(spot);
  });
});
