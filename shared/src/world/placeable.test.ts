import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  defaultDataConfig,
  setDataConfig,
  type Placeable,
  type PlacementRule,
} from "../config/index.ts";
import { TILE_BOUNDS } from "../geometry/bounds/index.ts";
import type { Pos } from "../geometry/pos.ts";
import { takeFromInventory } from "../item/inventory.ts";
import { itemTypes, type Inventory } from "../item/types.ts";
import { portSpotNear } from "../process/ports.ts";
import { getRecipe } from "../process/recipes.ts";
import type { BuildingPorts, PortSpot } from "../process/types.ts";
import { buildingTypes } from "./entity/buildings.ts";
import { createPile } from "./entity/create/pile.ts";
import { createRobot } from "./entity/create/robot.ts";
import { createSite } from "./entity/create/site.ts";
import {
  canAfford,
  place,
  placedAt,
  placedName,
  placementAt,
  termsOf,
} from "./placeable.ts";
import type { PlacedKind } from "./placed-kind.ts";
import { worldPosToRegionIds } from "./space/region.ts";
import { plantTypes } from "./structure/growing.ts";
import type { ConduitLeg } from "./structure/helpers.ts";
import { conduitTypes } from "./structure/types.ts";
import { tiles, tileToId, type Tile } from "./terrain/types.ts";
import { World } from "./world.ts";

vi.mock("./entity/create/pile.ts", () => ({ createPile: vi.fn() }));
vi.mock("./entity/create/robot.ts", () => ({ createRobot: vi.fn() }));
vi.mock("./entity/create/site.ts", () => ({ createSite: vi.fn() }));
vi.mock(import("../process/ports.ts"), async importOriginal => ({
  ...(await importOriginal()),
  portSpotNear: vi.fn(),
}));
vi.mock(import("../item/inventory.ts"), async importOriginal => ({
  ...(await importOriginal()),
  takeFromInventory: vi.fn(),
}));

const [itemType] = itemTypes;
const ground =
  tiles.find(tile => tile !== "water") ??
  raise(new Error("Every tile is water"));
const otherGround =
  tiles.find(tile => tile !== ground) ??
  raise(new Error("Only one tile exists"));
const [building] = buildingTypes;
const [otherStructure] = plantTypes;

const robotKind: PlacedKind = { domain: "entity", type: "robot" };
const pileKind: PlacedKind = { domain: "entity", type: "pile" };
const buildingKind: PlacedKind = { domain: "entity", type: building };
const [conduit] = conduitTypes;
const conduitKind: PlacedKind = { domain: "structure", type: conduit };
const pumpKind: PlacedKind = { domain: "pump", type: "pump" };
const inputKind: PlacedKind = { domain: "port", type: "input" };
const outputKind: PlacedKind = { domain: "port", type: "output" };

// A point part way across a tile.
const spot: Pos = [20.75, 6.25];
const centre: Pos = [20.5, 6.5];

const stepsOf = (tilesLong: number) =>
  tilesLong * defaultDataConfig.world.subTileSideLength;

// What `itemType` places in the tests, under the rules a test gives.
const placing = (rules: PlacementRule[] = [], cost = 1): Placeable => ({
  kind: robotKind,
  cost,
  rules,
});

// What `itemType` lays as a conduit.
const laying = (rules: PlacementRule[] = [], cost = 1): Placeable => ({
  kind: conduitKind,
  cost,
  rules,
});

// The default config, placing only `placeable` for `itemType`.
const placingOnly = (placeable: Placeable): void => {
  setDataConfig({
    ...defaultDataConfig,
    placing: {
      ...defaultDataConfig.placing,
      placeables: { [itemType]: placeable },
    },
  });
};

// A world with the region `spot` is in, all of it `tile`.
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

describe("termsOf", () => {
  it("takes the item which places a kind of thing, and its rules", () => {
    const rules: PlacementRule[] = [{ type: "deniedTiles", tiles: [] }];
    placingOnly(placing(rules, 3));

    expect(termsOf(robotKind)).toEqual({
      needs: [{ type: itemType, count: 3 }],
      rules,
    });
  });

  it("takes a building's materials, and holds its tool without using it up", () => {
    const construction =
      defaultDataConfig.processing.construction[building] ??
      raise(new Error(`A ${building} can't be built`));

    expect(termsOf(buildingKind)).toEqual({
      needs: [
        ...getRecipe(construction.recipe).inputs,
        { type: defaultDataConfig.placing.tool, count: 0 },
      ],
      rules: construction.rules,
    });
  });

  it("takes nothing of what nothing places", () => {
    placingOnly(placing());

    expect(termsOf(pileKind)).toBeUndefined();
    expect(termsOf(conduitKind)).toBeUndefined();
  });
});

describe("placementAt", () => {
  it("says where, and what it takes, on free ground", () => {
    placingOnly(placing([], 3));

    expect(placementAt(worldOf(), robotKind, spot)).toEqual({
      type: "entity",
      kind: robotKind,
      position: spot,
      needs: [{ type: itemType, count: 3 }],
    });
  });

  it("gives nothing for a kind which can't be placed", () => {
    placingOnly(placing());

    expect(placementAt(worldOf(), pileKind, spot)).toBeNull();
  });

  it("gives nothing where a rule applies and the terrain isn't loaded", () => {
    placingOnly(placing([{ type: "deniedTiles", tiles: [] }]));

    expect(placementAt(new World(), robotKind, spot)).toBeNull();
  });

  it("gives a placement with no rules on loaded terrain", () => {
    placingOnly(placing());

    expect(placementAt(worldOf(), robotKind, spot)).not.toBeNull();
  });

  it("gives nothing where the terrain is not loaded, even with no rules", () => {
    placingOnly(placing());

    expect(placementAt(new World(), robotKind, spot)).toBeNull();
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

      expect(placementAt(world, robotKind, spot)).toBeNull();
    }
  });

  it("gives a placement beside a structure", () => {
    placingOnly(placing());
    const world = worldOf();
    const { entities, structures } = defaultDataConfig;
    // Just touching what would be placed.
    const apart = (entities.bounds.robot[0] + structures.bounds.tree[0]) / 2;
    world.structures.addStructureAt(vector.add(spot, [apart, 0]), {
      type: "tree",
    });

    expect(placementAt(world, robotKind, spot)).not.toBeNull();
  });

  it("gives nothing where a belt runs, but does beside it", () => {
    placingOnly(placing());
    const world = worldOf();
    // Four tiles from the one two to the left of `spot`, running right.
    world.structures.addStructureAt([20, 6.5], {
      type: conduit,
      data: { facing: "right", length: stepsOf(4) },
    });

    expect(placementAt(world, robotKind, spot)).toBeNull();
    expect(
      placementAt(world, robotKind, vector.add(spot, [0, 2]))
    ).not.toBeNull();
  });

  it("gives nothing where a pile already is, but does beside it", () => {
    placingOnly(placing());
    const world = worldOf();
    world.entities.spawn({
      type: "pile",
      position: centre,
      bounds: defaultDataConfig.entities.bounds.pile,
    });

    expect(placementAt(world, robotKind, centre)).toBeNull();
    expect(
      placementAt(world, robotKind, vector.add(spot, [1, 0]))
    ).not.toBeNull();
  });

  it("gives a placement where something else lies", () => {
    placingOnly(placing());
    const world = worldOf();
    world.entities.spawn({
      type: "item",
      position: centre,
      bounds: defaultDataConfig.entities.bounds.item,
    });

    expect(placementAt(world, robotKind, spot)).not.toBeNull();
  });

  it("gives a placement only on the tiles an allowed rule lists", () => {
    placingOnly(placing([{ type: "allowedTiles", tiles: [ground] }]));

    expect(placementAt(worldOf(ground), robotKind, spot)).not.toBeNull();
    expect(placementAt(worldOf(otherGround), robotKind, spot)).toBeNull();
  });

  it("gives a placement except on the tiles a denied rule lists", () => {
    placingOnly(placing([{ type: "deniedTiles", tiles: [ground] }]));

    expect(placementAt(worldOf(ground), robotKind, spot)).toBeNull();
    expect(placementAt(worldOf(otherGround), robotKind, spot)).not.toBeNull();
  });

  it("gives nothing where any one rule refuses", () => {
    placingOnly(
      placing([
        { type: "allowedTiles", tiles: [ground] },
        { type: "deniedTiles", tiles: [ground] },
      ])
    );

    expect(placementAt(worldOf(ground), robotKind, spot)).toBeNull();
  });
});

describe("placementAt with a rule it does not know", () => {
  // as-never-needed: it has to be outside `PlacementRule`, so no typed value fits.
  const unknownRule = { type: "unknown" } as never;

  it("throws", () => {
    placingOnly(placing([unknownRule]));

    expect(() => placementAt(worldOf(), robotKind, spot)).toThrow();
  });
});

describe("placementAt for a building", () => {
  const construction =
    defaultDataConfig.processing.construction[building] ??
    raise(new Error(`A ${building} can't be built`));

  // The default config, with the rules a building is placed under.
  const buildingUnder = (rules: PlacementRule[]): void => {
    setDataConfig({
      ...defaultDataConfig,
      processing: {
        ...defaultDataConfig.processing,
        construction: { [building]: { ...construction, rules } },
      },
    });
  };

  it("says where it goes, and what raising it takes", () => {
    buildingUnder([]);

    expect(placementAt(worldOf(), buildingKind, spot)).toEqual({
      type: "entity",
      kind: buildingKind,
      position: placedAt(buildingKind, spot).position,
      needs: termsOf(buildingKind)?.needs,
    });
  });

  it("gives nothing for what can't be built", () => {
    setDataConfig({
      ...defaultDataConfig,
      processing: { ...defaultDataConfig.processing, construction: {} },
    });

    expect(placementAt(worldOf(), buildingKind, spot)).toBeNull();
  });

  it("gives nothing where a structure stands over it", () => {
    buildingUnder([]);
    const world = worldOf();
    world.structures.addStructureAt(spot, { type: "tree" });

    expect(placementAt(world, buildingKind, spot)).toBeNull();
  });

  it("allows a building only on the tiles its own rules allow", () => {
    buildingUnder([{ type: "allowedTiles", tiles: [ground] }]);

    expect(placementAt(worldOf(ground), buildingKind, spot)).not.toBeNull();
    expect(placementAt(worldOf(otherGround), buildingKind, spot)).toBeNull();
  });

  it("keeps the rules of each building to itself", () => {
    const other = buildingTypes[1];
    const otherBuilt =
      defaultDataConfig.processing.construction[other] ??
      raise(new Error(`A ${other} can't be built`));
    setDataConfig({
      ...defaultDataConfig,
      processing: {
        ...defaultDataConfig.processing,
        construction: {
          [building]: {
            ...construction,
            rules: [{ type: "deniedTiles", tiles: [ground] }],
          },
          [other]: { ...otherBuilt, rules: [] },
        },
      },
    });

    expect(placementAt(worldOf(ground), buildingKind, spot)).toBeNull();
    expect(
      placementAt(worldOf(ground), { domain: "entity", type: other }, spot)
    ).not.toBeNull();
  });
});

describe("placementAt for a run of belt", () => {
  // The middle of the tile a run starts on, within the region of `spot`.
  const start: Pos = [20.5, 6.5];
  const cost = 2;

  it("takes what it needs for each tile of a line, both ends included", () => {
    placingOnly(laying([], cost));

    expect(
      placementAt(worldOf(), conduitKind, start, [23.5, 6.5])
    ).toMatchObject({
      kind: conduitKind,
      needs: [{ type: itemType, count: cost * 4 }],
      legs: [{ facing: "right" }],
    });
  });

  it("takes what it needs for each tile of a turn, the corner once", () => {
    placingOnly(laying([], cost));

    expect(
      placementAt(worldOf(), conduitKind, start, [22.5, 8.5])
    ).toMatchObject({
      needs: [{ type: itemType, count: cost * 5 }],
      legs: [{ facing: "right" }, { facing: "down" }],
    });
  });

  it("is one tile when it has no end", () => {
    placingOnly(laying([], cost));

    expect(placementAt(worldOf(), conduitKind, start)).toMatchObject({
      needs: [{ type: itemType, count: cost }],
    });
  });

  it("gives nothing where a belt runs across one of its tiles", () => {
    placingOnly(laying());
    const world = worldOf();
    world.structures.addStructureAt([22.5, 6.5], {
      type: conduit,
      data: { facing: "down", length: stepsOf(1) },
    });

    expect(placementAt(world, conduitKind, start, [23.5, 6.5])).toBeNull();
    expect(placementAt(world, conduitKind, start, [21.5, 6.5])).not.toBeNull();
  });

  it("gives a placement over plants", () => {
    placingOnly(laying());
    const world = worldOf();
    world.structures.addStructureAt([22.5, 6.5], { type: otherStructure });

    expect(placementAt(world, conduitKind, start, [23.5, 6.5])).not.toBeNull();
  });

  it("faces as it is asked to, where that is a route", () => {
    placingOnly(laying());
    const facings = { from: "down", to: "right" } as const;

    expect(
      placementAt(worldOf(), conduitKind, start, [22.5, 8.5], facings)
    ).toMatchObject({ facings, legs: [{ facing: "down" }, {}] });
  });

  it("gives nothing for facings which make no route", () => {
    placingOnly(laying());
    const facings = { from: "left", to: "left" } as const;

    expect(
      placementAt(worldOf(), conduitKind, start, [22.5, 8.5], facings)
    ).toBeNull();
  });

  it("gives nothing where a rule refuses one of its tiles", () => {
    placingOnly(laying([{ type: "deniedTiles", tiles: [ground] }]));

    expect(placementAt(worldOf(ground), conduitKind, start)).toBeNull();
    expect(
      placementAt(worldOf(otherGround), conduitKind, start)
    ).not.toBeNull();
  });
});

describe("placementAt for a pump", () => {
  // The default config, placing a pump under `rules`.
  const pumpUnder = (rules: PlacementRule[] = []) => {
    placingOnly({ kind: pumpKind, cost: 1, rules });
  };

  it("puts it on the tile pointed at, facing up", () => {
    pumpUnder();

    expect(placementAt(worldOf(), pumpKind, spot)).toEqual({
      type: "pump",
      position: centre,
      facing: "up",
      needs: termsOf(pumpKind)?.needs,
    });
  });

  it("faces as it is asked to", () => {
    pumpUnder();
    const facings = { from: "left", to: "left" } as const;

    expect(placementAt(worldOf(), pumpKind, spot, spot, facings)).toMatchObject(
      { facing: "left" }
    );
  });

  it("gives nothing where a rule refuses the tile", () => {
    pumpUnder([{ type: "allowedTiles", tiles: [ground] }]);

    expect(placementAt(worldOf(otherGround), pumpKind, spot)).toBeNull();
  });
});

describe("placementAt for a port", () => {
  const edge: PortSpot = { tile: [0, 0], side: "left" };
  const elsewhere: PortSpot = { tile: [1, 1], side: "right" };

  // A world with a building at `centre`, holding `ports`.
  const withBuilding = (ports?: BuildingPorts) => {
    const world = worldOf();
    const bounds = defaultDataConfig.entities.bounds[building];
    const id = world.entities.spawn({
      type: building,
      position: centre,
      bounds,
      ...(ports != null && { ports }),
    });
    world.indexEntities();
    return { world, id, bounds };
  };

  beforeEach(() => {
    vi.mocked(portSpotNear).mockReset().mockReturnValue(edge);
  });

  it("puts the port on the spot of the building nearest the point, and takes what it needs", () => {
    const { world, id, bounds } = withBuilding();

    expect(placementAt(world, inputKind, spot)).toEqual({
      type: "port",
      kind: inputKind,
      building: id,
      spot: edge,
      needs: termsOf(inputKind)?.needs,
    });
    expect(portSpotNear).toHaveBeenCalledExactlyOnceWith(centre, bounds, spot);
  });

  it("gives nothing where no building stands", () => {
    const world = worldOf();
    // A structure and an entity which isn't a building are under the point.
    world.structures.addStructureAt(spot, { type: "tree" });
    world.entities.spawn({
      type: "pile",
      position: centre,
      bounds: defaultDataConfig.entities.bounds.pile,
    });
    world.indexEntities();

    expect(placementAt(world, inputKind, spot)).toBeNull();
    expect(portSpotNear).not.toHaveBeenCalled();
  });

  it("gives nothing where the building has no nearer edge", () => {
    const { world } = withBuilding();
    vi.mocked(portSpotNear).mockReturnValue(undefined);

    expect(placementAt(world, inputKind, spot)).toBeNull();
  });

  it("gives nothing for a spot which holds a port already, whichever kind it is", () => {
    const input = withBuilding({ inputs: [edge] });
    const output = withBuilding({ inputs: [], output: edge });

    expect(placementAt(input.world, inputKind, spot)).toBeNull();
    expect(placementAt(output.world, inputKind, spot)).toBeNull();
  });

  it("gives a port on another side of the tile, or on another tile of the side", () => {
    const aside = withBuilding({ inputs: [{ ...edge, side: "up" }] });
    const along = withBuilding({ inputs: [{ ...edge, tile: [0, 1] }] });

    expect(placementAt(aside.world, inputKind, spot)).not.toBeNull();
    expect(placementAt(along.world, inputKind, spot)).not.toBeNull();
  });

  it("gives nothing for a second output, but does for another input", () => {
    const { world } = withBuilding({ inputs: [], output: elsewhere });

    expect(placementAt(world, outputKind, spot)).toBeNull();
    expect(placementAt(world, inputKind, spot)).not.toBeNull();
  });

  it("gives an output to a building which has none", () => {
    const { world } = withBuilding({ inputs: [elsewhere] });

    expect(placementAt(world, outputKind, spot)).not.toBeNull();
  });
});

describe("canAfford", () => {
  const needs = [{ type: itemType, count: 3 }];

  it("holds what is needed when it has exactly that, or more", () => {
    expect(canAfford({ [itemType]: { count: 3 } }, needs)).toBe(true);
    expect(canAfford({ [itemType]: { count: 4 } }, needs)).toBe(true);
  });

  it("doesn't when it has too little, or none", () => {
    expect(canAfford({ [itemType]: { count: 2 } }, needs)).toBe(false);
    expect(canAfford({}, needs)).toBe(false);
  });

  it("wants one held of what none is used up of", () => {
    const tool = [{ type: itemType, count: 0 }];

    expect(canAfford({ [itemType]: { count: 1 } }, tool)).toBe(true);
    expect(canAfford({}, tool)).toBe(false);
  });

  it("is satisfied by needing nothing", () => {
    expect(canAfford({}, [])).toBe(true);
  });
});

describe("placedAt", () => {
  it("leaves what blocks nothing where it was put", () => {
    expect(placedAt(robotKind, spot).position).toEqual(spot);
  });

  it("lines what blocks others up with the tile pointed at", () => {
    expect(placedAt(pileKind, spot)).toEqual({
      position: centre,
      bounds: defaultDataConfig.entities.bounds.pile,
    });
  });

  it("gives a structure a tile", () => {
    expect(placedAt(conduitKind, spot)).toEqual({
      position: centre,
      bounds: TILE_BOUNDS,
    });
  });
});

describe("place", () => {
  const inventory: Inventory = { items: {} };
  const needs = [{ type: itemType, count: 3 }];

  // What each creator makes is not under test here, only which one is used.
  beforeEach(() => {
    vi.mocked(createRobot).mockReset();
    vi.mocked(createPile).mockReset();
    vi.mocked(createSite).mockReset();
    vi.mocked(takeFromInventory).mockReset();
  });

  it("takes what is needed, and puts a robot where it is placed", () => {
    const world = new World();

    place(
      world,
      { type: "entity", kind: robotKind, position: spot, needs },
      inventory
    );

    expect(takeFromInventory).toHaveBeenCalledExactlyOnceWith(
      inventory,
      itemType,
      3
    );
    expect(createRobot).toHaveBeenCalledExactlyOnceWith(world, spot);
  });

  it("takes what is needed, and puts a pile where it is placed", () => {
    const world = new World();

    place(
      world,
      { type: "entity", kind: pileKind, position: centre, needs },
      inventory
    );

    expect(takeFromInventory).toHaveBeenCalledExactlyOnceWith(
      inventory,
      itemType,
      3
    );
    expect(createPile).toHaveBeenCalledExactlyOnceWith(world, centre);
  });

  it("starts a building as its site", () => {
    const world = new World();

    place(
      world,
      { type: "entity", kind: buildingKind, position: centre, needs },
      inventory
    );

    expect(createSite).toHaveBeenCalledExactlyOnceWith(
      world,
      centre,
      { type: building },
      inventory
    );
    // The site takes its materials itself.
    expect(takeFromInventory).not.toHaveBeenCalled();
  });

  it.each(conduitTypes)(
    "takes what is needed, and lays every piece of a run of %s",
    type => {
      const world = new World();
      const data = { facing: "right", length: stepsOf(2) } as const;
      const leg: ConduitLeg = {
        facing: "right",
        head: [20.5, 6.5],
        pieces: [{ worldPos: [21, 6.5], data }],
      };
      const kind = { domain: "structure", type } as const;
      const facings = { from: "right", to: "right" } as const;

      place(
        world,
        { type: "run", kind, legs: [leg], facings, needs },
        inventory
      );

      expect(takeFromInventory).toHaveBeenCalledExactlyOnceWith(
        inventory,
        itemType,
        3
      );
      expect(world.structures.structureAt([20.5, 6.5], type)?.data).toEqual(
        data
      );
    }
  );

  it("clears the plants under a run, and no others", () => {
    const world = new World();
    world.structures.addStructureAt([20.5, 6.5], { type: otherStructure });
    world.structures.addStructureAt([20.5, 9.5], { type: otherStructure });
    const lying = world.entities.spawn({
      type: "item",
      position: [20.5, 6.5],
      bounds: defaultDataConfig.entities.bounds.item,
    });
    world.indexEntities();
    const data = { facing: "right", length: stepsOf(2) } as const;
    const leg: ConduitLeg = {
      facing: "right",
      head: [20.5, 6.5],
      pieces: [{ worldPos: [21, 6.5], data }],
    };
    const facings = { from: "right", to: "right" } as const;

    place(
      world,
      { type: "run", kind: conduitKind, legs: [leg], facings, needs },
      inventory
    );

    expect(world.structures.structureAt([20.5, 6.5])?.type).toBe(conduit);
    expect(world.structures.structureAt([20.5, 9.5])?.type).toBe(
      otherStructure
    );
    expect(world.entities.optGet(lying, "type")).toBe("item");
  });

  it("takes what is needed, and puts down a pump facing its way", () => {
    const world = new World();

    place(
      world,
      { type: "pump", position: centre, facing: "left", needs },
      inventory
    );

    expect(takeFromInventory).toHaveBeenCalledExactlyOnceWith(
      inventory,
      itemType,
      3
    );
    expect(world.structures.structureAt(centre, "pump")?.data).toEqual({
      facing: "left",
    });
  });

  it("throws on a placement it does not know", () => {
    // as-never-needed: it has to be outside `Placement`, so no typed value fits.
    const unknownPlacement = { type: "unknown", needs } as never;

    expect(() => {
      place(new World(), unknownPlacement, inventory);
    }).toThrow("Value not exhausted");
  });

  describe("a port", () => {
    const spotA: PortSpot = { tile: [0, 0], side: "left" };
    const spotB: PortSpot = { tile: [1, 1], side: "right" };

    // A building holding `ports`, and a port placed on it.
    const placed = (
      kind: Extract<PlacedKind, { domain: "port" }>,
      ports?: BuildingPorts
    ) => {
      const world = new World();
      const id = world.entities.spawn({
        position: centre,
        bounds: TILE_BOUNDS,
        ...(ports != null && { ports }),
      });
      place(
        world,
        { type: "port", kind, building: id, spot: spotB, needs },
        inventory
      );
      return world.entities.optGet(id, "ports");
    };

    it("takes what is needed, and gives a building its first input", () => {
      expect(placed({ domain: "port", type: "input" })).toEqual({
        inputs: [spotB],
      });
      expect(takeFromInventory).toHaveBeenCalledExactlyOnceWith(
        inventory,
        itemType,
        3
      );
    });

    it("adds an input to those it has, and keeps its output", () => {
      expect(
        placed(
          { domain: "port", type: "input" },
          { inputs: [spotA], output: spotA }
        )
      ).toEqual({ inputs: [spotA, spotB], output: spotA });
    });

    it("sets the output, and keeps the inputs", () => {
      expect(
        placed({ domain: "port", type: "output" }, { inputs: [spotA] })
      ).toEqual({ inputs: [spotA], output: spotB });
    });

    it("creates no entity", () => {
      placed({ domain: "port", type: "input" });

      expect(createSite).not.toHaveBeenCalled();
      expect(createRobot).not.toHaveBeenCalled();
      expect(createPile).not.toHaveBeenCalled();
    });
  });
});

describe("placedName", () => {
  const { localisation } = defaultDataConfig;

  it("names an entity from the entity names", () => {
    expect(placedName(robotKind)).toBe(localisation.entities.robot);
  });

  it("names a structure from the structure names", () => {
    expect(placedName(conduitKind)).toBe(localisation.structures[conduit]);
  });

  it("names a pump from the structure names", () => {
    expect(placedName(pumpKind)).toBe(localisation.structures.pump);
  });

  it("names a port from the item names", () => {
    expect(placedName(inputKind)).toBe(localisation.items.input_port);
    expect(placedName(outputKind)).toBe(localisation.items.output_port);
  });

  it("throws on a kind it does not know", () => {
    // as-never-needed: it has to be outside `PlacedKind`, so no typed value fits.
    const unknownKind = { domain: "unknown" } as never;

    expect(() => placedName(unknownKind)).toThrow("Value not exhausted");
  });
});
