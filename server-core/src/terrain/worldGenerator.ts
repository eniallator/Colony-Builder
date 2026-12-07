import {
  getDataConfig,
  regionIdToPos,
  regionToWorldPos,
  relativePosToSubRegionPos,
  structureBoundsOf,
  subRegionPosToId,
  tileToId,
  type Biome,
  type RegionId,
  type RegionStructures,
  type Tile,
  type WorldGenerator,
} from "@colony-builder/shared";
import alea from "alea";

import { biomeTile, createBiomeAt } from "./biome.ts";
import { fbm, seededNoise } from "./noise.ts";
import { createStoneAt } from "./stone.ts";

/** A generated tile, with the biome it belongs to for later passes. */
interface TerrainCell {
  tile: Tile;
  biome: Biome;
}

const idxToDeltaXY = (idx: number): [x: number, y: number] => {
  const { regionSideLength } = getDataConfig().world;
  return [idx % regionSideLength, Math.floor(idx / regionSideLength)];
};

/** Generates a region's tiles, each with the biome it belongs to. */
const generateTerrain = (
  id: RegionId,
  terrainAt: (x: number, y: number) => TerrainCell
): TerrainCell[] => {
  const { regionSideLength } = getDataConfig().world;
  const [originX, originY] = regionToWorldPos(...regionIdToPos(id));
  return Array.from({ length: regionSideLength ** 2 }, (_, idx) => {
    const [dx, dy] = idxToDeltaXY(idx);
    return terrainAt(originX + dx, originY + dy);
  });
};

/** Grows structures on a region's land, according to each tile's biome. */
const generateStructures = (
  seed: string,
  id: RegionId,
  terrain: TerrainCell[]
): RegionStructures => {
  const [regionX, regionY] = regionIdToPos(id);
  const random = alea(`${seed}:structures:${regionX},${regionY}`);
  const structures: RegionStructures = new Map();
  const { structures: grown, growsOn } = getDataConfig().generation.biomes;

  terrain.forEach(({ tile, biome }, idx) => {
    // Always draw, so one tile changing never shifts the others' structures.
    const [roll, offsetX, offsetY] = [random(), random(), random()];
    const growth = grown.get(biome);
    if (growth == null || roll >= growth.chance) return;
    // Only on tiles it can grow on, so never on water, stone or ore.
    if (growsOn.get(growth.structure.type)?.has(tile) !== true) return;

    const [dx, dy] = idxToDeltaXY(idx);
    const { width, height } = structureBoundsOf(
      growth.structure.type,
      growth.structure.data
    );
    // Its centre is picked so that all of it stays on the tile.
    structures.set(
      subRegionPosToId(
        ...relativePosToSubRegionPos(
          dx + width / 2 + offsetX * Math.max(0, 1 - width),
          dy + height / 2 + offsetY * Math.max(0, 1 - height)
        )
      ),
      growth.structure
    );
  });

  return structures;
};

const buildWorldGenerator = (seed: string): WorldGenerator => {
  const { noise: water, level: waterLevel } = getDataConfig().generation.water;
  const waterNoise = seededNoise(seed, "water");
  const biomeAt = createBiomeAt(seed);
  const stoneAt = createStoneAt(seed);

  const terrainAt = (x: number, y: number): TerrainCell => {
    const biome = biomeAt(x, y);
    const isLand = fbm(waterNoise, x, y, water) >= waterLevel;
    return {
      biome,
      tile: isLand ? (stoneAt(x, y) ?? biomeTile(biome)) : "water",
    };
  };

  return id => {
    const terrain = generateTerrain(id, terrainAt);
    return {
      tiles: terrain.map(({ tile }) => tileToId(tile)),
      structures: generateStructures(seed, id, terrain),
    };
  };
};

/** It is set up on first use, as it reads the config of the game it is for. */
export const createWorldGenerator = (seed: string): WorldGenerator => {
  let generator: WorldGenerator | undefined;
  return id => (generator ??= buildWorldGenerator(seed))(id);
};
