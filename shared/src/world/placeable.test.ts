import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { afterEach, describe, expect, it } from "vitest";

import {
  defaultDataConfig,
  setDataConfig,
  type Placeable,
  type PlacementRule,
} from "../config/index.ts";
import { TILE_BOUNDS } from "../geometry/bounds/index.ts";
import type { Pos } from "../geometry/pos.ts";
import { itemTypes } from "../item/types.ts";
import { createItem } from "./entity/create/item.ts";
import { createPile } from "./entity/create/pile.ts";
import { place, placeableAt, placedAt, placedName } from "./placeable.ts";
import { worldPosToRegionIds } from "./space/region.ts";
import { structureTypes } from "./structure/types.ts";
import { tiles, tileToId, type Tile } from "./terrain/types.ts";
import { World } from "./world.ts";

const [itemType] = itemTypes;
const otherType =
  itemTypes.find(tpe => tpe !== itemType) ??
  raise(new Error("There is only one item type"));
const ground =
  tiles.find(tile => tile !== "water") ??
  raise(new Error("Every tile is water"));
const otherGround =
  tiles.find(tile => tile !== ground) ??
  raise(new Error("Only one tile exists"));

/** A point part way across a tile. */
const spot: Pos = [20.75, 6.25];
const centre: Pos = [20.5, 6.5];

/** What `itemType` places in the tests, under the rules a test gives. */
const placing = (rules: PlacementRule[] = []): Placeable => ({
  domain: "entity",
  type: "robot",
  cost: 1,
  rules,
});

/** The default config, placing only `placeable` for `itemType`. */
const placingOnly = (placeable: Placeable): void => {
  setDataConfig({
    ...defaultDataConfig,
    placing: {
      ...defaultDataConfig.placing,
      placeables: new Map([[itemType, placeable]]),
    },
  });
};

/** A world with the region `spot` is in, all of it `tile`. */
const worldOf = (tile: Tile = ground) => {
  const world = new World();
  const [regionId] = worldPosToRegionIds(spot);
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

    expect(placeableAt(worldOf(), itemType, spot)).toBe(placeable);
  });

  it("gives nothing for an item which can't be placed", () => {
    placingOnly(placing());

    expect(placeableAt(worldOf(), otherType, spot)).toBeNull();
  });

  it("gives nothing for something nothing can put into the world", () => {
    placingOnly({
      domain: "structure",
      type: structureTypes[0],
      cost: 1,
      rules: [],
    });

    expect(placeableAt(worldOf(), itemType, spot)).toBeNull();
  });

  it("gives nothing for a building which can't be built", () => {
    setDataConfig({
      ...defaultDataConfig,
      placing: {
        ...defaultDataConfig.placing,
        placeables: new Map([
          [
            itemType,
            { domain: "entity", type: "carpenter", cost: 1, rules: [] },
          ],
        ]),
      },
      processing: { ...defaultDataConfig.processing, construction: new Map() },
    });

    expect(placeableAt(worldOf(), itemType, spot)).toBeNull();
  });

  it("gives nothing where a rule applies and the terrain isn't loaded", () => {
    placingOnly(placing([{ type: "deniedTiles", tiles: new Set() }]));

    expect(placeableAt(new World(), itemType, spot)).toBeNull();
  });

  it("gives what it places with no rules, wherever the terrain is", () => {
    const placeable = placing();
    placingOnly(placeable);

    expect(placeableAt(new World(), itemType, spot)).toBe(placeable);
  });

  it("gives nothing where a structure stands over it", () => {
    const standingOver: Pos[] = [
      [20.5, 6],
      [21, 6.75],
    ];
    placingOnly(placing());

    for (const pos of standingOver) {
      const world = worldOf();
      world.structures.addStructureAt(pos, { type: "tree" });

      expect(placeableAt(world, itemType, spot)).toBeNull();
    }
  });

  it("gives what it places beside a structure", () => {
    placingOnly(placing());
    const world = worldOf();
    const { entities, structures } = defaultDataConfig;
    // Just touching what would be placed.
    const apart =
      (entities.bounds.robot.width + structures.bounds.tree.width) / 2;
    world.structures.addStructureAt(vector.add(spot, [apart, 0]), {
      type: "tree",
    });

    expect(placeableAt(world, itemType, spot)).not.toBeNull();
  });

  it("gives nothing where a belt runs, but does beside it", () => {
    placingOnly(placing());
    const world = worldOf();
    // Four tiles from the one two to the left of `spot`, running right.
    world.structures.addStructureAt([20, 6.5], {
      type: "conveyor",
      data: {
        facing: "right",
        length: 4 * defaultDataConfig.world.subTileSideLength,
      },
    });

    expect(placeableAt(world, itemType, spot)).toBeNull();
    expect(
      placeableAt(world, itemType, vector.add(spot, [0, 2]))
    ).not.toBeNull();
  });

  it("gives nothing where a pile already is, but does beside it", () => {
    placingOnly(placing());
    const world = worldOf();
    createPile(world, centre);

    expect(placeableAt(world, itemType, centre)).toBeNull();
    expect(
      placeableAt(world, itemType, vector.add(spot, [1, 0]))
    ).not.toBeNull();
  });

  it("gives what it places where something else lies", () => {
    placingOnly(placing());
    const world = worldOf();
    createItem(world, { type: otherType, count: 1 }, centre);

    expect(placeableAt(world, itemType, spot)).not.toBeNull();
  });

  it("gives what it places only on the tiles an allowed rule lists", () => {
    placingOnly(placing([{ type: "allowedTiles", tiles: new Set([ground]) }]));

    expect(placeableAt(worldOf(ground), itemType, spot)).not.toBeNull();
    expect(placeableAt(worldOf(otherGround), itemType, spot)).toBeNull();
  });

  it("gives what it places except on the tiles a denied rule lists", () => {
    placingOnly(placing([{ type: "deniedTiles", tiles: new Set([ground]) }]));

    expect(placeableAt(worldOf(ground), itemType, spot)).toBeNull();
    expect(placeableAt(worldOf(otherGround), itemType, spot)).not.toBeNull();
  });

  it("gives nothing where any one rule refuses", () => {
    placingOnly(
      placing([
        { type: "allowedTiles", tiles: new Set([ground]) },
        { type: "deniedTiles", tiles: new Set([ground]) },
      ])
    );

    expect(placeableAt(worldOf(ground), itemType, spot)).toBeNull();
  });
});

describe("placeableAt with a rule it does not know", () => {
  // as-never-needed: it has to be outside `PlacementRule`, so no typed value fits.
  const unknownRule = { type: "unknown" } as never;

  it("throws", () => {
    placingOnly(placing([unknownRule]));

    expect(() => placeableAt(worldOf(), itemType, spot)).toThrow();
  });
});

describe("placedAt", () => {
  it("leaves what blocks nothing where it was put", () => {
    expect(placedAt(placing(), spot).position).toEqual(spot);
  });

  it("lines what blocks others up with the tile pointed at", () => {
    expect(placedAt({ domain: "entity", type: "pile" }, spot)).toEqual({
      position: centre,
      bounds: defaultDataConfig.entities.bounds.pile,
    });
  });

  it("gives a structure a tile", () => {
    const kind = { domain: "structure", type: structureTypes[0] } as const;

    expect(placedAt(kind, spot)).toEqual({
      position: centre,
      bounds: TILE_BOUNDS,
    });
  });
});

describe("place", () => {
  it("puts what the placeable places at the position", () => {
    const placeable = placing();
    const world = new World();

    place(world, placeable, centre, "right");

    const [id] = world.entities.query("type", "position");
    expect(id != null && world.entities.get(id, "type")).toBe(placeable.type);
    expect(id != null && world.entities.get(id, "position")).toEqual(centre);
  });

  it("starts a building as its site, turned the way it was placed", () => {
    const world = new World();

    place(
      world,
      { domain: "entity", type: "carpenter", cost: 1, rules: [] },
      [10.2, 9.8],
      "up"
    );

    const [id] = world.entities.query("type", "position");
    expect(id != null && world.entities.get(id, "type")).toBe("site");
    // Where the corner its tiles share is.
    expect(id != null && world.entities.get(id, "position")).toEqual([10, 10]);
    expect(id != null && world.entities.get(id, "result")).toEqual({
      type: "carpenter",
      facing: "up",
    });
  });

  it("puts nothing where nothing can put it", () => {
    const world = new World();

    place(
      world,
      { domain: "structure", type: structureTypes[0], cost: 1, rules: [] },
      centre,
      "right"
    );

    expect(world.entities.query("type")).toEqual([]);
  });
});

describe("placedName", () => {
  const { localisation } = defaultDataConfig;

  it("names an entity from the entity names", () => {
    expect(placedName({ domain: "entity", type: "robot" })).toBe(
      localisation.entities.robot
    );
  });

  it("names a structure from the structure names", () => {
    expect(placedName({ domain: "structure", type: structureTypes[0] })).toBe(
      localisation.structures[structureTypes[0]]
    );
  });
});
