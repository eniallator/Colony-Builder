import {
  binaryEncodable,
  codNumber,
  encArrayOf,
  encExact,
  encNumber,
  encObjectOf,
  encOneOf,
  encPartialRecordOf,
  encRecordOf,
  encString,
  encTupleOf,
  encUnionOf,
  isIntegerIn,
  type EncodableType,
} from "../encoding/index.ts";
import { encBounds } from "../geometry/bounds/types.ts";
import { encItemType, itemTypes } from "../item/types.ts";
import { encConfigRecipeId, encRecipe } from "../process/recipes.ts";
import { encPortKind } from "../process/types.ts";
import { allEntityTypes, sizedEntityTypes } from "../world/entity/types.ts";
import { encPlacedKind } from "../world/placed-kind.ts";
import { encGrowingType, encSproutType } from "../world/structure/growing.ts";
import { encStructureData, structureTypes } from "../world/structure/types.ts";
import { biomes, tiles } from "../world/terrain/types.ts";

const encFloat = encNumber("f64");
const encCount = encNumber("u32");

const encU32AtLeast = (min: number) =>
  binaryEncodable(isIntegerIn(min, 2 ** 32 - 1), codNumber.u32);

// What one kind of game object is called.
const encName = encString("u8");

// How many of an item a drop gives.
const encDropCount = encUnionOf(
  encObjectOf({ type: encExact("constant"), value: encCount }),
  encObjectOf({
    type: encExact("range"),
    min: encCount,
    max: encCount,
    // Above 1 makes the smaller counts likelier.
    exponent: encFloat,
  })
);

// What gathering something gives.
const encDrop = encObjectOf({
  type: encItemType,
  count: encDropCount,
});
export type Drop = EncodableType<typeof encDrop>;

// The shape of a fractal noise.
const encFbm = encObjectOf({
  scale: encFloat,
  octaves: encCount,
  lacunarity: encFloat,
  persistence: encFloat,
});
export type Fbm = EncodableType<typeof encFbm>;

// One thing a spot must satisfy for something to be placed there.
const encPlacementRule = encUnionOf(
  // The spot must be one of these tiles.
  encObjectOf({
    type: encExact("allowedTiles"),
    tiles: encArrayOf(encOneOf(tiles)),
  }),
  // The spot must be none of these tiles.
  encObjectOf({
    type: encExact("deniedTiles"),
    tiles: encArrayOf(encOneOf(tiles)),
  })
);
export type PlacementRule = EncodableType<typeof encPlacementRule>;

const encPlaceableTerms = {
  // How many of the item placing it uses up, for each tile of a belt.
  cost: encCount,
  // All of these must allow the spot, as well as it being free.
  rules: encArrayOf(encPlacementRule),
};

// What an item places, and what that takes.
const encPlaceable = encObjectOf({
  // What placing it puts down.
  kind: encPlacedKind,
  ...encPlaceableTerms,
});
export type Placeable = EncodableType<typeof encPlaceable>;

// A semantic version: major, minor and patch.
export const encSemver = encTupleOf(
  encNumber("u16"),
  encNumber("u16"),
  encNumber("u16")
);
export type Semver = EncodableType<typeof encSemver>;

/**
 * Every tunable value of the game, by domain. The server owns it and sends it
 * to each client on connecting.
 */
export const encDataConfig = encObjectOf({
  // Kept first, so that it can be read from the start of an encoded config.
  version: encSemver,

  save: encObjectOf({
    // Seconds between saves.
    interval: encFloat,
  }),

  time: encObjectOf({
    // Server ticks per second.
    tps: encNumber("u8"),
    // Longest step, in seconds, a tick or frame may advance by.
    maxDelta: encFloat,
  }),

  world: encObjectOf({
    // Tiles along one side of a region.
    regionSideLength: encU32AtLeast(2),
    // Steps along one side of a tile, which is what a sub-tile is.
    subTileSideLength: encU32AtLeast(1),
    // Regions along one side of what a player has loaded.
    loadedSideLength: encNumber("u8"),
    // Regions along one side of what a player keeps before it is unloaded.
    unloadedSideLength: encNumber("u8"),
    // Regions along one side of what is simulated around each player.
    simulatedSideLength: encNumber("u8"),
  }),

  camera: encObjectOf({
    initialZoom: encNumber("u8"),
    minZoom: encNumber("u8"),
    maxZoom: encNumber("u8"),
  }),

  player: encObjectOf({
    speed: encFloat,
  }),

  robot: encObjectOf({
    speed: encFloat,
  }),

  conveyor: encObjectOf({
    speed: encFloat,
    // How near the centre of a belt, in tiles, an item is pulled to it.
    centerSnapDistance: encFloat,
    // How near, in tiles, an item comes to one in front before it waits.
    spacing: encFloat,
    // How many runs of its recipe a building's input port takes in advance.
    portRuns: encCount,
    // How near, in tiles, the pointer must be to something a belt can join for it to snap there.
    snapDistance: encFloat,
  }),

  items: encObjectOf({
    // How near, squared, an entity must be to pick an item up.
    pickupSqrRadius: encFloat,
    // How far, in tiles along each axis, a dropped item may scatter.
    dropJitterRadius: encFloat,
    // How many items, of all types, a building holds before its work stops.
    buildingCapacity: encCount,
  }),

  entities: encObjectOf({
    // How large, in tiles, each type of entity of a fixed size is.
    bounds: encRecordOf(encOneOf(sizedEntityTypes), encBounds),
  }),

  tasks: encObjectOf({
    // Seconds a gather takes.
    duration: encFloat,
    // Seconds taking a site or building apart takes.
    dismantleDuration: encFloat,
    // How near, in tiles, an entity must be to its target to work on it.
    radius: encFloat,
    // Most tasks an entity can hold, within the ids a task can have.
    maxTasks: encNumber("u16"),
  }),

  processing: encObjectOf({
    // Every recipe, each at the index which is its id.
    recipes: encArrayOf(encRecipe),
    // How each type of processor works.
    processors: encPartialRecordOf(
      encOneOf(allEntityTypes),
      encObjectOf({
        // Seconds a recipe takes it.
        duration: encFloat,
        // The recipes it can make.
        recipes: encArrayOf(encConfigRecipeId),
      })
    ),
    // How the site of each type of building is worked.
    construction: encPartialRecordOf(
      encOneOf(allEntityTypes),
      encObjectOf({
        // Seconds raising it takes.
        duration: encFloat,
        // Takes the materials it is built from, and makes nothing.
        recipe: encConfigRecipeId,
        // All of these must allow the spot, as well as it being free.
        rules: encArrayOf(encPlacementRule),
      })
    ),
  }),

  structures: encObjectOf({
    // How large, in tiles, each structure of a fixed size is.
    bounds: encObjectOf({
      cactus: encBounds,
      tree: encBounds,
      mushroom: encBounds,
      fern: encBounds,
      spruce: encBounds,
      ice_crystal: encBounds,
      obsidian: encBounds,
      sulfur_crystal: encBounds,
      bones: encBounds,
      dry_scrub: encBounds,
    }),
    // The tiles each kind of structure can be placed on.
    placeableOn: encPartialRecordOf(
      encOneOf(structureTypes),
      encArrayOf(encOneOf(tiles))
    ),
    // How each growing structure grows.
    growth: encRecordOf(
      encGrowingType,
      encObjectOf({
        // Seconds it takes to grow.
        duration: encFloat,
        // The size it is drawn at as it starts, and once grown.
        sproutSize: encFloat,
        grownSize: encFloat,
      })
    ),
  }),

  farming: encObjectOf({
    // How far, in tiles, a farm's field reaches round it.
    reach: encNumber("u8"),
  }),

  sprouting: encObjectOf({
    // Seconds between chances to sprout.
    interval: encFloat,
    // What sprouts on the ground beside each kind of lake.
    lakeside: encPartialRecordOf(
      encOneOf(tiles),
      encObjectOf({
        type: encSproutType,
        // The chance per tile beside the lake as the world is made.
        chance: encFloat,
        // The chance per tile beside the lake at each interval after.
        sproutChance: encFloat,
      })
    ),
  }),

  placing: encObjectOf({
    // How near, in tiles, an entity must be to a spot to place an item there.
    radius: encFloat,
    placeables: encPartialRecordOf(encItemType, encPlaceable),
    // The item which must be held to place a building: it isn't used up.
    tool: encItemType,
  }),

  drops: encObjectOf({
    tiles: encPartialRecordOf(encOneOf(tiles), encArrayOf(encDrop)),
    // For a belt, what it gives is for each tile of it.
    structures: encPartialRecordOf(
      encOneOf(structureTypes),
      encArrayOf(encDrop)
    ),
    // What picking an entity up gives, besides whatever it holds.
    entities: encPartialRecordOf(encOneOf(allEntityTypes), encArrayOf(encDrop)),
    ports: encPartialRecordOf(encPortKind, encArrayOf(encDrop)),
  }),

  generation: encObjectOf({
    seed: encString("u8"),
    lake: encObjectOf({
      noise: encFbm,
      // Below this the noise is a lake.
      level: encFloat,
      // Picks between a biome's lake tiles.
      kind: encFbm,
      // Points along one side of the sample which splits the kinds evenly.
      kindSampleSide: encCount,
      // Tiles between those points.
      kindSampleStep: encFloat,
    }),
    biomes: encObjectOf({
      // Tiles along one side of the grid cells which each have a biome.
      cellSize: encFloat,
      climate: encFbm,
      warp: encFbm,
      warpStrength: encFloat,
      // Where in climate (moisture, then temperature) each biome sits, the tile
      // it is made of, and the tiles its lakes can be.
      definitions: encRecordOf(
        encOneOf(biomes),
        encObjectOf({
          centre: encTupleOf(encFloat, encFloat),
          tile: encOneOf(tiles),
          lakeTiles: encArrayOf(encOneOf(tiles)),
        })
      ),
      // What a biome grows, and the chance per land tile that each does.
      structures: encPartialRecordOf(
        encOneOf(biomes),
        encArrayOf(
          encObjectOf({ structure: encStructureData, chance: encFloat })
        )
      ),
    }),
    stone: encObjectOf({
      vein: encFbm,
      presence: encFbm,
      oreKind: encFbm,
      // Points along one side of the sample which splits the ores evenly.
      oreSampleSide: encCount,
      // Tiles between those points.
      oreSampleStep: encFloat,
      veinWidth: encFloat,
      presenceStart: encFloat,
      presenceFull: encFloat,
      // The height from which stone shows, and ore.
      stoneHeight: encFloat,
      oreHeight: encFloat,
    }),
  }),

  // What each kind of game object is called, as the player reads it.
  localisation: encObjectOf({
    items: encRecordOf(encOneOf(itemTypes), encName),
    tiles: encRecordOf(encOneOf(tiles), encName),
    structures: encRecordOf(encOneOf(structureTypes), encName),
    entities: encRecordOf(encOneOf(allEntityTypes), encName),
  }),

  textures: encObjectOf({
    baseUrl: encString("u16"),
  }),

  fog: encObjectOf({
    // Seconds the fog the game starts under takes to clear a step.
    fadeStepSeconds: encFloat,
    /**
     * Tiles (a sprite's size, on the screen) from the middle of the view that
     * the fog the game starts under clears by with each step.
     */
    introCellsPerStep: encFloat,
    // Tiles along one side of the repeating map of cloud, as the fog zoomed far out.
    cloudTiles: encU32AtLeast(1),
  }),
});
export type DataConfig = EncodableType<typeof encDataConfig>;
