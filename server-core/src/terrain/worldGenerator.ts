import {
  getDataConfig,
  idxToPos,
  regionIdToPos,
  regionToWorldPos,
  relativePosToSubTilePos,
  structureBoundsOf,
  subTilePosToId,
  tileToId,
  type Biome,
  type Pos,
  type RegionId,
  type RegionStructures,
  type Tile,
  type WorldGenerator,
} from "@colony-builder/shared";
import alea from "alea";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { biomeTile, createBiomeAt } from "./biome.ts";
import { fbm, seededNoise } from "./noise.ts";
import { createStoneAt } from "./stone.ts";

// A generated tile, with the biome it belongs to for later passes.
interface TerrainCell {
  tile: Tile;
  biome: Biome;
}

// Grows structures on a region's land, according to each tile's biome.
const generateStructures = (
  seed: string,
  id: RegionId,
  terrain: TerrainCell[]
): RegionStructures => {
  const random = alea(`${seed}:structures:${regionIdToPos(id).join()}`);
  const structures: RegionStructures = new Map();
  const {
    generation: {
      biomes: { structures: grown },
    },
    structures: { placeableOn },
    world: { regionSideLength },
  } = getDataConfig();

  terrain.forEach(({ tile, biome }, idx) => {
    // Always draw, so one tile changing never shifts the others' structures.
    const roll = random();
    const offset: Pos = [random(), random()];
    // The roll lands in at most one growth, each taking a share of it by its chance.
    const growths = grown[biome] ?? [];
    const growth = growths.find(
      (_, i) =>
        roll <
        growths.slice(0, i + 1).reduce((total, { chance }) => total + chance, 0)
    );
    if (growth == null) return;
    // Only on tiles it can be placed on.
    if (placeableOn[growth.structure.type]?.includes(tile) !== true) return;

    const bounds = structureBoundsOf(
      growth.structure.type,
      growth.structure.data
    );
    // Its centre is picked so that all of it stays on the tile.
    const room = pipe(
      bounds,
      vector.multiply(-1),
      vector.add(1),
      vector.max(0)
    );
    const centre = pipe(
      offset,
      vector.multiply(room),
      vector.add(vector.divide(bounds, 2)),
      vector.add(idxToPos(idx, regionSideLength))
    );
    structures.set(
      subTilePosToId(relativePosToSubTilePos(centre)),
      growth.structure
    );
  });

  return structures;
};

const buildWorldGenerator = (seed: string): WorldGenerator => {
  const {
    lake: { noise: lake, level: lakeLevel },
    biomes,
  } = getDataConfig().generation;
  // The label is kept as it was, so a seed's lakes stay where they were.
  const lakeNoise = seededNoise(seed, "water");
  const biomeAt = createBiomeAt(seed);
  const stoneAt = createStoneAt(seed);

  return id => {
    const { regionSideLength } = getDataConfig().world;
    const origin = regionToWorldPos(regionIdToPos(id));
    const terrain = Array.from(
      { length: regionSideLength ** 2 },
      (_, idx): TerrainCell => {
        const pos = vector.add(origin, idxToPos(idx, regionSideLength));
        const biome = biomeAt(pos);
        const isLand = fbm(lakeNoise, pos, lake) >= lakeLevel;
        return {
          biome,
          tile: isLand
            ? (stoneAt(pos) ?? biomeTile(biome))
            : biomes.definitions[biome].lakeTile,
        };
      }
    );
    return {
      tiles: terrain.map(({ tile }) => tileToId(tile)),
      structures: generateStructures(seed, id, terrain),
    };
  };
};

// It is set up on first use, as it reads the config of the game it is for.
export const createWorldGenerator = (seed: string): WorldGenerator => {
  let generator: WorldGenerator | undefined;
  return id => (generator ??= buildWorldGenerator(seed))(id);
};
