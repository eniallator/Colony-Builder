import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { World } from "../../index.ts";
import { createPile } from "./pile.ts";

/** A point part way across a tile. */
const spot = Vector.create(20.75, 6.25);
const centre = Vector.create(20.5, 6.5);

describe("createPile", () => {
  it("stands where it is put, holding nothing", () => {
    const world = new World();
    const id = createPile(world, centre.copy());

    expect(world.entities.get(id, "type")).toBe("pile");
    expect(world.entities.get(id, "position")).toEqual(centre);
    expect(world.entities.get(id, "inventory")).toEqual({ items: {} });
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
