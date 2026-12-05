import {
  encExact,
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encRecordOf,
  encSetOf,
  encString,
  encTransform,
  encUnionOf,
  isIntegerIn,
  type EncodableType,
} from "../encoding/index.ts";
import { encItemId } from "../item/types.ts";
import { encRecipe, encRecipeId } from "../process/recipes.ts";
import { allEntityTypes } from "../world/entity/types.ts";
import { structureTypes } from "../world/structure/types.ts";
import { tiles } from "../world/terrain/types.ts";

const encFloat = encNumber("f64");
const encCount = encNumber("u32");

const encU32AtLeast = (min: number) =>
  encTransform(
    encNumber("u32"),
    isIntegerIn(min, 2 ** 32 - 1),
    value => value,
    value => value
  );

/** How many of an item a drop gives. */
const encDropCount = encUnionOf(
  encObjectOf({ type: encExact("constant"), value: encCount }),
  encObjectOf({
    type: encExact("range"),
    min: encCount,
    max: encCount,
    /** Above 1 makes the smaller counts likelier. */
    exponent: encFloat,
  })
);

/** What gathering something gives. */
const encDrop = encObjectOf({ id: encItemId, count: encDropCount });
export type Drop = EncodableType<typeof encDrop>;

/**
 * Every tunable value of the game, by domain. The server owns it and sends it
 * to each client on connecting.
 */
export const encDataConfig = encObjectOf({
  time: encObjectOf({
    /** Server ticks per second. */
    tps: encNumber("u8"),
    /** Longest step, in seconds, a tick or frame may advance by. */
    maxDelta: encFloat,
  }),

  world: encObjectOf({
    /** Tiles along one side of a region. */
    regionSideLength: encU32AtLeast(2),
    /** Steps along one side of a tile, which is what a sub-region is. */
    subRegionSideLength: encU32AtLeast(1),
    /** Regions along one side of what a player has loaded. */
    loadedSideLength: encNumber("u8"),
    /** Regions along one side of what a player keeps before it is unloaded. */
    unloadedSideLength: encNumber("u8"),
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
    /** How near the centre of a belt, in tiles, an item is pulled to it. */
    centerSnapDistance: encFloat,
  }),

  items: encObjectOf({
    /** How near, squared, an entity must be to pick an item up. */
    pickupSqrRadius: encFloat,
    /** Width of a dropped item, in tiles. */
    tiles: encFloat,
  }),

  tasks: encObjectOf({
    /** Seconds a gather takes. */
    duration: encFloat,
    /** How near, in tiles, an entity must be to its target to work on it. */
    radius: encFloat,
    /** Most tasks an entity can hold. */
    maxTasks: encCount,
  }),

  processing: encObjectOf({
    /** Seconds a recipe takes. */
    duration: encFloat,
    recipes: encRecordOf(encRecipeId, encRecipe),
    /** The recipes each type of processor can make. */
    processors: encMapOf(encOneOf(allEntityTypes), encSetOf(encRecipeId)),
  }),

  placing: encObjectOf({
    /** How near, in tiles, an entity must be to a spot to place an item there. */
    radius: encFloat,
  }),

  drops: encObjectOf({
    tiles: encMapOf(encOneOf(tiles), encDrop),
    structures: encMapOf(encOneOf(structureTypes), encDrop),
    /** What picking an entity up gives, besides whatever it holds. */
    entities: encMapOf(encOneOf(allEntityTypes), encDrop),
  }),

  textures: encObjectOf({
    baseUrl: encString("u16"),
  }),
});
export type DataConfig = EncodableType<typeof encDataConfig>;
