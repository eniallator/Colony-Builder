import {
  getDataConfig,
  type Biome,
  type Pos,
  type Tile,
} from "@colony-builder/shared";
import alea from "alea";
import { raise, tuple } from "niall-utils/core";
import { memoize, typedToEntries } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { fbm, seededNoise } from "./noise.ts";

export const biomeTile = (biome: Biome): Tile =>
  getDataConfig().generation.biomes.definitions[biome].tile;

/**
 * The world is cut into jittered grid cells, each with one centre point, and
 * every tile belongs to its nearest centre (a Voronoi diagram). A cell's biome
 * comes from the climate at its centre, so neighbouring cells often share a
 * biome and merge into bigger regions. Cells are convex and roughly round, so
 * biomes are compact and can never form thin slivers.
 */

/**
 * Tiles are grouped into square blocks, which share the work of ruling sites
 * out. It divides the cell size, so each block lies within one cell.
 */
const BLOCK_SIZE = 15;

const MAX_CACHED = 4096;

interface Site {
  centre: Pos;
  biome: Biome;
}

interface Block {
  /** The sites which could be nearest to one of the block's warped tiles. */
  sites: Site[];
  /** The biome those sites share, if they do: then every tile has it. */
  biome: Biome | undefined;
}

const OFFSETS = [-2, -1, 0, 1, 2];
const NEIGHBOURS = OFFSETS.flatMap(dy => OFFSETS.map(dx => tuple(dx, dy)));

const nearestBiome = (moisture: number, fertility: number): Biome => {
  const climate: Pos = [moisture, fertility];
  const biomeCentres = typedToEntries(
    getDataConfig().generation.biomes.definitions
  );
  const nearest = biomeCentres.reduce<{
    item: (typeof biomeCentres)[number];
    climateSqrDist: number;
  } | null>((best, item) => {
    const climateSqrDist = vector.sqrDistTo(climate, item[1].centre);
    return best == null || climateSqrDist < best.climateSqrDist
      ? { item, climateSqrDist }
      : best;
  }, null);
  return nearest?.item[0] ?? raise(new Error("There are no biomes"));
};

export const createBiomeAt = (seed: string): ((pos: Pos) => Biome) => {
  const {
    cellSize,
    climate: climateNoise,
    warp,
    warpStrength,
  } = getDataConfig().generation.biomes;
  const warpX = seededNoise(seed, "warp-x");
  const warpY = seededNoise(seed, "warp-y");
  const moisture = seededNoise(seed, "moisture");
  const fertility = seededNoise(seed, "fertility");

  const siteAt = memoize(
    (cx: number, cy: number): Site => {
      const random = alea(`${seed}:cell:${cx},${cy}`);
      const centre = tuple(
        (cx + random()) * cellSize,
        (cy + random()) * cellSize
      );
      return {
        centre,
        biome: nearestBiome(
          fbm(moisture, centre, climateNoise),
          fbm(fertility, centre, climateNoise)
        ),
      };
    },
    (cx, cy) => `${cx},${cy}`,
    MAX_CACHED
  );

  const blockAt = memoize(
    (bx: number, by: number): Block => {
      // The bounds of everywhere the warp can move the block's tiles to.
      const low = pipe(
        [bx, by],
        vector.multiply(BLOCK_SIZE),
        vector.sub(warpStrength)
      );
      const high = vector.add(low, BLOCK_SIZE + 2 * warpStrength);
      const [lowX, lowY] = low;
      const [highX, highY] = high;
      const corners: Pos[] = [low, high, [lowX, highY], [highX, lowY]];

      const cx = Math.floor((bx * BLOCK_SIZE) / cellSize);
      const cy = Math.floor((by * BLOCK_SIZE) / cellSize);
      const around = NEIGHBOURS.map(([dx, dy]) => siteAt(cx + dx, cy + dy));
      // Every point in the bounds has some site at least this near, so one
      // whose closest approach to them is further is never the nearest.
      const reach = Math.min(
        ...around.map(({ centre }) =>
          Math.max(...corners.map(corner => vector.sqrDistTo(centre, corner)))
        )
      );
      const sites = around.filter(
        ({ centre }) =>
          vector.sqrDistTo(centre, vector.clamp(centre, low, high)) <= reach
      );

      const shared = sites[0]?.biome;
      return {
        sites,
        biome: sites.every(({ biome }) => biome === shared)
          ? shared
          : undefined,
      };
    },
    (bx, by) => `${bx},${by}`,
    MAX_CACHED
  );

  return pos => {
    const [blockX, blockY] = pipe(pos, vector.divide(BLOCK_SIZE), vector.floor);
    const block = blockAt(blockX, blockY);
    // Well inside a biome, so there is no need to warp or search.
    if (block.biome != null) return block.biome;

    const offset: Pos = [fbm(warpX, pos, warp), fbm(warpY, pos, warp)];
    const point = pipe(offset, vector.multiply(warpStrength), vector.add(pos));

    // Each distance is worked out once, as this runs for many tiles.
    return block.sites
      .map(({ centre, biome }) => tuple(vector.sqrDistTo(point, centre), biome))
      .reduce((best, site) => (site[0] < best[0] ? site : best))[1];
  };
};
