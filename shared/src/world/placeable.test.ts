import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { afterEach, describe, expect, it } from "vitest";

import {
  defaultDataConfig,
  setDataConfig,
  type Placeable,
  type PlacementRule,
} from "../config/index.ts";
import { itemIds } from "../item/types.ts";
import { createItem } from "./entity/item.ts";
import { createPile } from "./entity/pile.ts";
import { place, placeableAt } from "./placeable.ts";
import { worldPosToRegionIds } from "./region.ts";
import { structureTypes } from "./structure/types.ts";
import { tiles, tileToId, type Tile } from "./terrain/types.ts";
import { World } from "./world.ts";

const [itemId, otherId] = itemIds;
const ground =
  tiles.find(tile => tile !== "water") ??
  raise(new Error("Every tile is water"));
const otherGround =
  tiles.find(tile => tile !== ground) ??
  raise(new Error("Only one tile exists"));

/** A point part way across a tile. */
const spot = Vector.create(20.75, 6.25);
const centre = Vector.create(20.5, 6.5);

/** What `itemId` places in the tests, under the rules a test gives. */
const placing = (rules: PlacementRule[] = []): Placeable => ({
  domain: "entity",
  type: "robot",
  cost: 1,
  rules,
});

/** The default config, placing only `placeable` for `itemId`. */
const placingOnly = (placeable: Placeable): void => {
  setDataConfig({
    ...defaultDataConfig,
    placing: {
      ...defaultDataConfig.placing,
      placeables: new Map([[itemId, placeable]]),
    },
  });
};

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

afterEach(() => {
  setDataConfig(defaultDataConfig);
});

describe("placeableAt", () => {
  it("gives what the item places on free ground", () => {
    const placeable = placing();
    placingOnly(placeable);

    expect(placeableAt(worldOf(), itemId, spot)).toBe(placeable);
  });

  it("gives nothing for an item which can't be placed", () => {
    placingOnly(placing());

    expect(placeableAt(worldOf(), otherId, spot)).toBeNull();
  });

  it("gives nothing for something nothing can put into the world", () => {
    placingOnly({
      domain: "structure",
      type: structureTypes[0],
      cost: 1,
      rules: [],
    });

    expect(placeableAt(worldOf(), itemId, spot)).toBeNull();
  });

  it("gives nothing where a rule applies and the terrain isn't loaded", () => {
    placingOnly(placing([{ type: "deniedTiles", tiles: new Set() }]));

    expect(placeableAt(new World(), itemId, spot)).toBeNull();
  });

  it("gives what it places with no rules, wherever the terrain is", () => {
    const placeable = placing();
    placingOnly(placeable);

    expect(placeableAt(new World(), itemId, spot)).toBe(placeable);
  });

  it.each([
    [20, 6],
    [20.5, 6.9],
  ])("gives nothing where a structure stands at %s, %s", (x, y) => {
    placingOnly(placing());
    const world = worldOf();
    world.structures.addStructureAt(x, y, { type: "tree", data: undefined });

    expect(placeableAt(world, itemId, spot)).toBeNull();
  });

  it("gives what it places beside a structure", () => {
    placingOnly(placing());
    const world = worldOf();
    world.structures.addStructureAt(21, 6, { type: "tree", data: undefined });

    expect(placeableAt(world, itemId, spot)).not.toBeNull();
  });

  it("gives nothing where a belt runs, but does beside it", () => {
    placingOnly(placing());
    const world = worldOf();
    // Four tiles from the one two to the left of `spot`, running right.
    world.structures.addStructureAt(18.5, 6.5, {
      type: "conveyor",
      data: {
        facing: "right",
        length: 4 * defaultDataConfig.world.subRegionSideLength,
      },
    });

    expect(placeableAt(world, itemId, spot)).toBeNull();
    expect(placeableAt(world, itemId, spot.copy().add([0, 1]))).not.toBeNull();
  });

  it("gives nothing where a pile already is, but does beside it", () => {
    placingOnly(placing());
    const world = worldOf();
    createPile(world, spot);

    expect(placeableAt(world, itemId, centre)).toBeNull();
    expect(placeableAt(world, itemId, spot.copy().add([1, 0]))).not.toBeNull();
  });

  it("gives what it places where something else lies", () => {
    placingOnly(placing());
    const world = worldOf();
    createItem(world, { id: otherId, count: 1 }, centre.copy());

    expect(placeableAt(world, itemId, spot)).not.toBeNull();
  });

  it("gives what it places only on the tiles an allowed rule lists", () => {
    placingOnly(placing([{ type: "allowedTiles", tiles: new Set([ground]) }]));

    expect(placeableAt(worldOf(ground), itemId, spot)).not.toBeNull();
    expect(placeableAt(worldOf(otherGround), itemId, spot)).toBeNull();
  });

  it("gives what it places except on the tiles a denied rule lists", () => {
    placingOnly(placing([{ type: "deniedTiles", tiles: new Set([ground]) }]));

    expect(placeableAt(worldOf(ground), itemId, spot)).toBeNull();
    expect(placeableAt(worldOf(otherGround), itemId, spot)).not.toBeNull();
  });

  it("gives nothing where any one rule refuses", () => {
    placingOnly(
      placing([
        { type: "allowedTiles", tiles: new Set([ground]) },
        { type: "deniedTiles", tiles: new Set([ground]) },
      ])
    );

    expect(placeableAt(worldOf(ground), itemId, spot)).toBeNull();
  });
});

describe("placeableAt with a rule it does not know", () => {
  // as-never-needed: it has to be outside `PlacementRule`, so no typed value fits.
  const unknownRule = { type: "unknown" } as never;

  it("throws", () => {
    placingOnly(placing([unknownRule]));

    expect(() => placeableAt(worldOf(), itemId, spot)).toThrow();
  });
});

describe("place", () => {
  it("puts what the placeable places at the position", () => {
    const placeable = placing();
    const world = new World();

    place(world, placeable, centre);

    const [id] = world.entities.query("type", "position");
    expect(id != null && world.entities.get(id, "type")).toBe(placeable.type);
    expect(id != null && world.entities.get(id, "position")).toEqual(centre);
  });

  it("puts nothing where nothing can put it", () => {
    const world = new World();

    place(
      world,
      { domain: "structure", type: structureTypes[0], cost: 1, rules: [] },
      centre
    );

    expect(world.entities.query("type")).toEqual([]);
  });
});
