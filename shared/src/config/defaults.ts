import { unsafeBounds } from "../geometry/bounds/index.ts";
import type { ItemType } from "../item/types.ts";
import { createProcessingConfig } from "./processing.ts";
import type { DataConfig, Drop } from "./types.ts";

// A drop of `min` to `max` of an item, favouring fewer as `exponent` grows.
const dropRange = (
  type: ItemType,
  min: number,
  max: number,
  exponent: number = 1
): Drop => ({ type, count: { type: "range", min, max, exponent } });

// A drop of exactly `value` of an item.
const dropConstant = (type: ItemType, value: number): Drop => ({
  type,
  count: { type: "constant", value },
});

// The configuration a server starts with unless it is given another.
export const defaultDataConfig: DataConfig = {
  time: { tps: 20, maxDelta: 1 / 10 },
  world: {
    regionSideLength: 16,
    subTileSideLength: 16,
    loadedSideLength: 16,
    unloadedSideLength: 20,
  },
  camera: { initialZoom: 6, minZoom: 2, maxZoom: 6 },
  player: { speed: 7 },
  robot: { speed: 5 },
  conveyor: {
    speed: 2,
    centerSnapDistance: 0.08,
    spacing: 0.6,
    portRuns: 3,
    snapDistance: 1,
  },
  items: { pickupSqrRadius: 1, dropJitterRadius: 0.4, buildingCapacity: 50 },
  entities: {
    bounds: {
      player: unsafeBounds([0.5, 0.5]),
      robot: unsafeBounds([0.625, 0.625]),
      item: unsafeBounds([0.5, 0.5]),
      pile: unsafeBounds([1, 1]),
      carpenter: unsafeBounds([3, 3]),
      loom: unsafeBounds([3, 3]),
      machinist: unsafeBounds([3, 3]),
      farm: unsafeBounds([3, 3]),
    },
  },
  tasks: { duration: 3, dismantleDuration: 10, radius: 0.5, maxTasks: 255 },
  processing: createProcessingConfig({
    recipes: {
      chop_split_logs: {
        inputs: [{ type: "log", count: 1 }],
        outputs: [{ type: "split_logs", count: 4 }],
      },
      spin_twine: {
        inputs: [{ type: "fibre", count: 3 }],
        outputs: [{ type: "twine", count: 1 }],
      },
      make_mallet: {
        inputs: [
          { type: "split_logs", count: 1 },
          { type: "rock", count: 2 },
          { type: "twine", count: 1 },
        ],
        outputs: [{ type: "mallet", count: 1 }],
      },
      saw_planks: {
        inputs: [{ type: "split_logs", count: 2 }],
        outputs: [{ type: "planks", count: 1 }],
      },
      weave_fabric: {
        inputs: [{ type: "twine", count: 6 }],
        outputs: [{ type: "fabric", count: 1 }],
      },
      make_conveyor: {
        inputs: [
          { type: "planks", count: 2 },
          { type: "fabric", count: 1 },
        ],
        outputs: [{ type: "conveyor", count: 1 }],
      },
      make_input_port: {
        inputs: [
          { type: "conveyor", count: 1 },
          { type: "planks", count: 2 },
        ],
        outputs: [{ type: "input_port", count: 1 }],
      },
      make_output_port: {
        inputs: [
          { type: "conveyor", count: 1 },
          { type: "planks", count: 2 },
        ],
        outputs: [{ type: "output_port", count: 1 }],
      },
    },
    processors: {
      pile: {
        duration: 7,
        recipes: ["chop_split_logs", "spin_twine", "make_mallet"],
      },
      carpenter: { duration: 5, recipes: ["chop_split_logs", "saw_planks"] },
      loom: { duration: 5, recipes: ["spin_twine", "weave_fabric"] },
      machinist: {
        duration: 5,
        recipes: ["make_conveyor", "make_input_port", "make_output_port"],
      },
      // It makes no recipe. Its duration is what tending one plot takes.
      farm: { duration: 2, recipes: [] },
    },
    construction: {
      carpenter: {
        duration: 20,
        inputs: [
          { type: "split_logs", count: 8 },
          { type: "rock", count: 4 },
          { type: "twine", count: 6 },
        ],
        rules: [{ type: "deniedTiles", tiles: ["water"] }],
      },
      loom: {
        duration: 20,
        inputs: [
          { type: "twine", count: 8 },
          { type: "split_logs", count: 6 },
          { type: "rock", count: 4 },
        ],
        rules: [{ type: "deniedTiles", tiles: ["water"] }],
      },
      machinist: {
        duration: 20,
        inputs: [
          { type: "fabric", count: 1 },
          { type: "rock", count: 4 },
          { type: "split_logs", count: 4 },
          { type: "planks", count: 2 },
        ],
        rules: [{ type: "deniedTiles", tiles: ["water"] }],
      },
      farm: {
        duration: 20,
        inputs: [
          { type: "split_logs", count: 6 },
          { type: "rock", count: 4 },
          { type: "twine", count: 4 },
        ],
        rules: [{ type: "deniedTiles", tiles: ["water"] }],
      },
    },
  }),
  structures: {
    bounds: {
      cactus: unsafeBounds([0.5, 0.5]),
      tree: unsafeBounds([0.5, 0.5]),
      mushroom: unsafeBounds([0.25, 0.25]),
      fern: unsafeBounds([0.5, 0.5]),
      spruce: unsafeBounds([0.5, 0.5]),
      ice_crystal: unsafeBounds([0.5, 0.5]),
    },
    placeableOn: {
      tree: ["grass", "marsh", "moss"],
      cactus: ["sand"],
      mushroom: ["grass", "marsh", "moss"],
      fern: ["grass", "marsh", "moss"],
      spruce: ["snow"],
      ice_crystal: ["snow", "ice"],
    },
  },
  farming: {
    reach: 2,
    plants: {
      // A farmed tree stays small enough not to hide its farm.
      tree: { duration: 60, sproutSize: 0.2, grownSize: 0.5 },
      cactus: { duration: 45, sproutSize: 0.3, grownSize: 1 },
      mushroom: { duration: 30, sproutSize: 0.3, grownSize: 1 },
      fern: { duration: 30, sproutSize: 0.3, grownSize: 1 },
      spruce: { duration: 60, sproutSize: 0.2, grownSize: 0.5 },
      ice_crystal: { duration: 45, sproutSize: 0.3, grownSize: 1 },
    },
  },
  placing: {
    radius: 5,
    placeables: {
      robot: {
        kind: { domain: "entity", type: "robot" },
        cost: 1,
        rules: [],
      },
      rock: {
        kind: { domain: "entity", type: "pile" },
        cost: 4,
        rules: [{ type: "deniedTiles", tiles: ["water"] }],
      },
      conveyor: {
        kind: { domain: "structure", type: "conveyor" },
        cost: 1,
        rules: [{ type: "deniedTiles", tiles: ["water"] }],
      },
      input_port: {
        kind: { domain: "port", type: "input" },
        cost: 1,
        rules: [],
      },
      output_port: {
        kind: { domain: "port", type: "output" },
        cost: 1,
        rules: [],
      },
    },
    tool: "mallet",
  },
  drops: {
    tiles: {
      iron_deposit: [dropRange("iron_ore", 1, 3)],
      copper_deposit: [dropRange("copper_ore", 1, 3)],
      stone: [dropRange("rock", 1, 3)],
    },
    structures: {
      tree: [dropRange("bark", 1, 2, 1.5), dropRange("log", 1, 4, 1.5)],
      cactus: [dropRange("cactus", 1, 4, 1.5)],
      mushroom: [dropRange("mushroom", 1, 3)],
      fern: [dropRange("fibre", 1, 3)],
      spruce: [dropRange("resin", 1, 2, 1.5), dropRange("log", 1, 4, 1.5)],
      ice_crystal: [dropRange("ice", 1, 3)],
      conveyor: [dropConstant("conveyor", 1)],
    },
    entities: {
      robot: [dropConstant("robot", 1)],
      pile: [dropConstant("rock", 4)],
    },
  },
  localisation: {
    items: {
      iron_ore: "Iron Ore",
      copper_ore: "Copper Ore",
      log: "Log",
      cactus: "Cactus",
      mushroom: "Mushroom",
      fibre: "Fibre",
      bark: "Bark",
      resin: "Resin",
      ice: "Ice",
      robot: "Robot",
      rock: "Rock",
      twine: "Twine",
      split_logs: "Split Logs",
      planks: "Planks",
      mallet: "Mallet",
      fabric: "Fabric",
      conveyor: "Conveyor",
      input_port: "Input Port",
      output_port: "Output Port",
    },
    tiles: {
      grass: "Grass",
      marsh: "Marsh",
      moss: "Moss",
      water: "Water",
      sand: "Sand",
      stone: "Stone",
      iron_deposit: "Iron Deposit",
      copper_deposit: "Copper Deposit",
      snow: "Snow",
      ice: "Ice",
    },
    structures: {
      cactus: "Cactus",
      tree: "Tree",
      mushroom: "Mushroom",
      fern: "Fern",
      spruce: "Spruce",
      ice_crystal: "Ice Crystal",
      conveyor: "Conveyor",
    },
    entities: {
      player: "Player",
      robot: "Robot",
      item: "Item",
      pile: "Pile",
      carpenter: "Carpenter",
      loom: "Loom",
      machinist: "Machinist",
      farm: "Farm",
      site: "Site",
    },
  },
  generation: {
    lake: {
      noise: { scale: 0.015, octaves: 2, lacunarity: 2, persistence: 0.5 },
      level: -0.6,
    },
    biomes: {
      cellSize: 150,
      climate: { scale: 0.0025, octaves: 2, lacunarity: 2, persistence: 0.5 },
      warp: { scale: 0.012, octaves: 4, lacunarity: 2, persistence: 0.7 },
      warpStrength: 10,
      definitions: {
        plains: { centre: [-0.15, -0.15], tile: "grass", lakeTile: "water" },
        desert: { centre: [-0.15, 0.25], tile: "sand", lakeTile: "water" },
        swamp: { centre: [0.15, -0.15], tile: "marsh", lakeTile: "water" },
        jungle: { centre: [0.15, 0.25], tile: "moss", lakeTile: "water" },
        tundra: { centre: [0, -0.45], tile: "snow", lakeTile: "ice" },
      },
      structures: {
        plains: [{ structure: { type: "tree" }, chance: 0.005 }],
        desert: [{ structure: { type: "cactus" }, chance: 0.02 }],
        swamp: [{ structure: { type: "mushroom" }, chance: 0.01 }],
        jungle: [{ structure: { type: "fern" }, chance: 0.02 }],
        tundra: [
          { structure: { type: "spruce" }, chance: 0.008 },
          { structure: { type: "ice_crystal" }, chance: 0.004 },
        ],
      },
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
  fog: { fadeStepSeconds: 0.1, introCellsPerStep: 3, cloudTiles: 384 },
};
