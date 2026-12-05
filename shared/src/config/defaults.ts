import type { ItemId } from "../item/types.ts";
import type { StructureType } from "../world/structure/types.ts";
import type { Tile } from "../world/terrain/types.ts";
import type { DataConfig, Drop } from "./types.ts";

const TPS = 20;

/** A drop of `min` to `max` of an item, favouring fewer as `exponent` grows. */
const dropRange = (
  id: ItemId,
  min: number,
  max: number,
  exponent: number = 1
): Drop => ({ id, count: { type: "range", min, max, exponent } });

/** A drop of exactly `value` of an item. */
const dropConstant = (id: ItemId, value: number): Drop => ({
  id,
  count: { type: "constant", value },
});

/** The configuration a server starts with unless it is given another. */
export const defaultDataConfig: DataConfig = {
  time: { tps: TPS, maxDelta: 2 / TPS },
  world: {
    regionSideLength: 16,
    subRegionSideLength: 16,
    loadedSideLength: 16,
    unloadedSideLength: 20,
  },
  camera: { initialZoom: 6, minZoom: 2, maxZoom: 6 },
  player: { speed: 10 },
  robot: { speed: 5 },
  conveyor: { speed: 2, centerSnapDistance: 0.08 },
  items: { pickupSqrRadius: 1, tiles: 0.5 },
  tasks: { duration: 3, radius: 0.5, maxTasks: 255 },
  processing: {
    duration: 5,
    recipes: {
      chop_log: {
        inputs: [{ id: "log", count: 1 }],
        outputs: [{ id: "split_logs", count: 4 }],
      },
      spin_twine: {
        inputs: [{ id: "fibre", count: 5 }],
        outputs: [{ id: "twine", count: 1 }],
      },
      craft_mallet: {
        inputs: [
          { id: "split_logs", count: 1 },
          { id: "rock", count: 2 },
          { id: "twine", count: 2 },
        ],
        outputs: [{ id: "mallet", count: 1 }],
      },
    },
    processors: new Map([
      ["pile", new Set(["chop_log", "spin_twine", "craft_mallet"])],
    ]),
  },
  placing: {
    radius: 5,
    placeables: new Map([
      ["robot", { domain: "entity", type: "robot", cost: 1, rules: [] }],
      [
        "rock",
        {
          domain: "entity",
          type: "pile",
          cost: 4,
          rules: [{ type: "deniedTiles", tiles: new Set(["water"]) }],
        },
      ],
    ]),
  },
  drops: {
    tiles: new Map([
      ["iron_deposit", dropRange("iron_ore", 1, 3)],
      ["copper_deposit", dropRange("copper_ore", 1, 3)],
      ["stone", dropRange("rock", 1, 3)],
    ]),
    structures: new Map([
      ["tree", dropRange("log", 1, 4, 1.5)],
      ["cactus", dropRange("cactus", 1, 4, 1.5)],
      ["mushroom", dropRange("mushroom", 1, 3)],
      ["fern", dropRange("fibre", 1, 3)],
    ]),
    entities: new Map([
      ["robot", dropConstant("robot", 1)],
      ["pile", dropConstant("rock", 4)],
    ]),
  },
  generation: {
    water: {
      noise: { scale: 0.015, octaves: 2, lacunarity: 2, persistence: 0.5 },
      level: -0.6,
    },
    biomes: {
      cellSize: 150,
      climate: { scale: 0.0025, octaves: 2, lacunarity: 2, persistence: 0.5 },
      warp: { scale: 0.012, octaves: 4, lacunarity: 2, persistence: 0.7 },
      warpStrength: 10,
      definitions: {
        plains: { centre: [-0.2, 0.25], tile: "grass" },
        desert: { centre: [-0.2, -0.25], tile: "sand" },
        swamp: { centre: [0.2, -0.25], tile: "marsh" },
        jungle: { centre: [0.2, 0.25], tile: "moss" },
      },
      structures: new Map([
        [
          "plains",
          { structure: { type: "tree", data: undefined }, chance: 0.005 },
        ],
        [
          "desert",
          { structure: { type: "cactus", data: undefined }, chance: 0.02 },
        ],
        [
          "swamp",
          { structure: { type: "mushroom", data: undefined }, chance: 0.01 },
        ],
        [
          "jungle",
          { structure: { type: "fern", data: undefined }, chance: 0.02 },
        ],
      ]),
      growsOn: new Map<StructureType, Set<Tile>>([
        ["tree", new Set(["grass", "marsh", "moss"])],
        ["cactus", new Set(["sand"])],
        ["mushroom", new Set(["marsh"])],
        ["fern", new Set(["moss"])],
      ]),
    },
    stone: {
      vein: { scale: 0.03, octaves: 2, lacunarity: 2, persistence: 0.5 },
      presence: { scale: 0.015, octaves: 1, lacunarity: 2, persistence: 0.5 },
      oreKind: { scale: 0.01, octaves: 1, lacunarity: 2, persistence: 0.5 },
      oreSampleSide: 64,
      oreSampleStep: 50,
      veinWidth: 0.12,
      presenceStart: 0.7,
      presenceFull: 0.77,
      stoneHeight: 0.1,
      oreHeight: 0.7,
    },
  },
  textures: { baseUrl: "textures/" },
  fog: { fadeStepSeconds: 0.1, introCellsPerStep: 3 },
};
