import {
  encNumber,
  encObjectOf,
  encString,
  type BinaryEncodable,
  type CodecValue,
  type EncodableType,
} from "../encoding/index.ts";
import { getDataConfig } from "./holder.ts";

const encFloat = encNumber("f64");
const encCount = encNumber("u32");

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
    regionSideLength: encNumber("u8"),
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
  }),

  placing: encObjectOf({
    /** How near, in tiles, an entity must be to a spot to place an item there. */
    radius: encFloat,
  }),

  textures: encObjectOf({
    baseUrl: encString("u16"),
  }),
});
export type DataConfig = EncodableType<typeof encDataConfig>;

/**
 * An encoding built from the config in force, once there is one. It is built on
 * first use and again whenever the config changes, so it can be declared where
 * the config is not yet known.
 */
export const encWithConfig = <const T extends CodecValue>(
  build: (config: DataConfig) => BinaryEncodable<T>
): BinaryEncodable<T> => {
  let built: { config: DataConfig; enc: BinaryEncodable<T> } | null = null;
  const current = (): BinaryEncodable<T> => {
    const config = getDataConfig();
    if (built?.config !== config) built = { config, enc: build(config) };
    return built.enc;
  };

  return {
    guard: (value): value is T => current().guard(value),
    codec: {
      size: value => current().codec.size(value),
      write: (cursor, value) => {
        current().codec.write(cursor, value);
      },
      read: cursor => current().codec.read(cursor),
    },
    encode: value => current().encode(value),
    decode: bytes => current().decode(bytes),
  };
};
