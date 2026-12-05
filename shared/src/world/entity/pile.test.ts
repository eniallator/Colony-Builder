import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { itemIds } from "../../item/types.ts";
import { World } from "../index.ts";
import { worldPosToRegionIds } from "../region.ts";
import { tiles, tileToId, type Tile } from "../terrain/types.ts";
import { createItem } from "./item.ts";
import { canPlacePile, createPile, pileAt } from "./pile.ts";

const ground =
  tiles.find(tile => tile !== "water") ??
  raise(new Error("Every tile is water"));

/** A point part way across a tile. */
const spot = Vector.create(20.75, 6.25);
const centre = Vector.create(20.5, 6.5);

/** A world with the region `spot` is in, all of it `tile`. */
const worldOf = (tile: Tile = ground) => {
  const world = new World();
  const [regionId] = worldPosToRegionIds(...spot.toArray());
  world.terrain.add(
    regionId,
    Array.from({ length: defaultDataConfig.world.regionSideLength ** 2 }, () =>
      tileToId(tile)
    )
  );
  return world;
};

describe("canPlacePile", () => {
  it.each(tiles.filter(tile => tile !== "water"))("allows %s", tile => {
    expect(canPlacePile(worldOf(tile), spot)).toBe(true);
  });

  it("refuses water", () => {
    expect(canPlacePile(worldOf("water"), spot)).toBe(false);
  });

  it("refuses terrain which isn't loaded", () => {
    expect(canPlacePile(new World(), spot)).toBe(false);
  });

  it.each([
    [20, 6],
    [20.5, 6.9],
  ])("refuses a tile with a structure standing at %s, %s", (x, y) => {
    const world = worldOf();
    world.structures.addStructureAt(x, y, { type: "tree", data: undefined });

    expect(canPlacePile(world, spot)).toBe(false);
  });

  it("allows a tile beside a structure", () => {
    const world = worldOf();
    world.structures.addStructureAt(21, 6, { type: "tree", data: undefined });

    expect(canPlacePile(world, spot)).toBe(true);
  });

  it("refuses a tile a belt runs over, but not one beside it", () => {
    const world = worldOf();
    // Four tiles from the one two to the left of `spot`, running right. A
    // belt's length is in sixteenths of a region.
    world.structures.addStructureAt(18.5, 6.5, {
      type: "conveyor",
      data: {
        facing: "right",
        length: 4 * defaultDataConfig.world.regionSideLength,
      },
    });

    expect(canPlacePile(world, spot)).toBe(false);
    expect(canPlacePile(world, spot.copy().add([0, 1]))).toBe(true);
  });

  it("refuses a tile which already has a pile", () => {
    const world = worldOf();
    createPile(world, spot);

    expect(canPlacePile(world, centre)).toBe(false);
  });

  it("allows a tile beside a pile", () => {
    const world = worldOf();
    createPile(world, spot.copy().add([1, 0]));

    expect(canPlacePile(world, spot)).toBe(true);
  });

  it("allows a tile with something else lying on it", () => {
    const world = worldOf();
    const [itemId] = itemIds;
    createItem(world, { id: itemId, count: 1 }, centre.copy());

    expect(canPlacePile(world, spot)).toBe(true);
  });
});

describe("pileAt", () => {
  it.each([
    [20, 6],
    [20.9, 6.9],
  ])("finds the pile over a tile from %s, %s", (x, y) => {
    const world = new World();
    const id = createPile(world, spot);

    expect(pileAt(world, Vector.create(x, y))).toBe(id);
  });

  it("finds no pile beside one, nor in whatever else lies there", () => {
    const world = new World();
    createPile(world, spot.copy().add([1, 0]));
    const [itemId] = itemIds;
    createItem(world, { id: itemId, count: 1 }, centre.copy());

    expect(pileAt(world, spot)).toBeUndefined();
  });
});

describe("createPile", () => {
  it("covers the tile it is placed on, holding nothing", () => {
    const world = new World();
    const id = createPile(world, spot);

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
