import {
  getWorldConfig,
  idxToPos,
  posToIdx,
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
  type StructureData,
  type Tile,
  type WorldGenerator,
} from "@colony-builder/shared";
import alea from "alea";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { biomeTile, createBiomeAt } from "./biome.ts";
import { byChance } from "./chance.ts";
import { createLakeTileAt } from "./lake.ts";
import { lakesideGrowths } from "./lakeside.ts";
import { fbm, seededNoise } from "./noise.ts";
import { createStoneAt } from "./stone.ts";

// A generated tile, with the biome it belongs to for later passes.
interface TerrainCell {
  tile: Tile;
  biome: Biome;
}

// Grows structures on a region's land, according to each tile's biome and the
// lakes beside it.
const generateStructures = (
  seed: string,
  id: RegionId,
  terrain: TerrainCell[],
  cellAt: (pos: Pos) => TerrainCell
): RegionStructures => {
  const random = alea(`${seed}:structures:${regionIdToPos(id).join()}`);
  const lakesideRandom = alea(`${seed}:lakeside:${regionIdToPos(id).join()}`);
  const structures: RegionStructures = new Map();
  const {
    generation: {
      biomes: { structures: grown },
    },
    structures: { placeableOn },
    world: { regionSideLength },
  } = getWorldConfig();

  const origin = regionToWorldPos(regionIdToPos(id));
  // Reaches past the region's edges.
  const tileAt = (pos: Pos): Tile => {
    const local = vector.sub(pos, origin);
    const cell = vector.inBounds(local, regionSideLength, 0)
      ? terrain[posToIdx(local, regionSideLength)]
      : undefined;
    return (cell ?? cellAt(pos)).tile;
  };

  terrain.forEach(({ tile, biome }, idx) => {
    // Always draw, so one tile changing never shifts the others' structures.
    const roll = random();
    const lakesideRoll = lakesideRandom();
    const offset: Pos = [random(), random()];

    const wild = byChance(grown[biome] ?? [], roll)?.structure;
    const sprout = byChance(
      lakesideGrowths(
        vector.add(origin, idxToPos(idx, regionSideLength)),
        tileAt
      ),
      lakesideRoll
    );
    // Only on tiles it can be placed on.
    const structure: StructureData | undefined =
      wild != null && placeableOn[wild.type]?.includes(tile) === true
        ? wild
        : sprout != null
          ? { type: sprout.type }
          : undefined;
    if (structure == null) return;

    const bounds = structureBoundsOf(structure.type, structure.data);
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
    structures.set(subTilePosToId(relativePosToSubTilePos(centre)), structure);
  });

  return structures;
};

const buildWorldGenerator = (seed: string): WorldGenerator => {
  const { noise: lake, level: lakeLevel } = getWorldConfig().generation.lake;
  // The label is kept as it was, so a seed's lakes stay where they were.
  const lakeNoise = seededNoise(seed, "water");
  const biomeAt = createBiomeAt(seed);
  const stoneAt = createStoneAt(seed);
  const lakeTileAt = createLakeTileAt(seed);
  const cellAt = (pos: Pos): TerrainCell => {
    const biome = biomeAt(pos);
    const isLand = fbm(lakeNoise, pos, lake) >= lakeLevel;
    return {
      biome,
      tile: isLand
        ? (stoneAt(pos) ?? biomeTile(biome))
        : lakeTileAt(pos, biome),
    };
  };

  return id => {
    const { regionSideLength } = getWorldConfig().world;
    const origin = regionToWorldPos(regionIdToPos(id));
    const terrain = Array.from({ length: regionSideLength ** 2 }, (_, idx) =>
      cellAt(vector.add(origin, idxToPos(idx, regionSideLength)))
    );
    return {
      tiles: terrain.map(({ tile }) => tileToId(tile)),
      structures: generateStructures(seed, id, terrain, cellAt),
    };
  };
};

// It is set up on first use, as it reads the config of the game it is for.
export const createWorldGenerator = (seed: string): WorldGenerator => {
  let generator: WorldGenerator | undefined;
  return id => (generator ??= buildWorldGenerator(seed))(id);
};
