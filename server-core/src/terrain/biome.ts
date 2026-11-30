import type { Tile } from "@colony-builder/shared";
import alea from "alea";
import { tuple } from "niall-utils/core";
import { memoize, typedToEntries } from "niall-utils/data";
import { Vector } from "vectyped";

import { fbm, seededNoise, type FbmOptions } from "./noise.ts";

interface BiomeDef {
  centre: [moisture: number, fertility: number];
  tile: Tile;
}

export const BIOMES = {
  plains: { centre: [-0.2, 0.25], tile: "grass" },
  desert: { centre: [-0.2, -0.25], tile: "sand" },
  swamp: { centre: [0.2, -0.25], tile: "marsh" },
  jungle: { centre: [0.2, 0.25], tile: "moss" },
} satisfies Record<string, BiomeDef>;

export type Biome = keyof typeof BIOMES;

export const biomeTile = (biome: Biome): Tile => BIOMES[biome].tile;

const biomeCentres = typedToEntries(BIOMES);

/**
 * The world is cut into jittered grid cells, each with one centre point, and
 * every tile belongs to its nearest centre (a Voronoi diagram). A cell's biome
 * comes from the climate at its centre, so neighbouring cells often share a
 * biome and merge into bigger regions. Cells are convex and roughly round, so
 * biomes are compact and can never form thin slivers.
 */

const BIOME_CELL_SIZE = 150;

const CLIMATE: FbmOptions = {
  scale: 0.0025,
  octaves: 2,
  lacunarity: 2,
  persistence: 0.5,
};

const WARP_STRENGTH = 10;
const WARP: FbmOptions = {
  scale: 0.012,
  octaves: 4,
  lacunarity: 2,
  persistence: 0.7,
};

/**
 * Tiles are grouped into square blocks, which share the work of ruling sites
 * out. It divides `BIOME_CELL_SIZE`, so each block lies within one cell.
 */
const BLOCK_SIZE = 15;

const MAX_CACHED = 4096;

interface Site {
  centre: Vector<2>;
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
  const climate = Vector.create(moisture, fertility);
  return biomeCentres.reduce((best, entry) =>
    climate.sqrDistTo(entry[1].centre) < climate.sqrDistTo(best[1].centre)
      ? entry
      : best
  )[0];
};

export const createBiomeAt = (
  seed: string
): ((x: number, y: number) => Biome) => {
  const warpX = seededNoise(seed, "warp-x");
  const warpY = seededNoise(seed, "warp-y");
  const moisture = seededNoise(seed, "moisture");
  const fertility = seededNoise(seed, "fertility");

  const siteAt = memoize(
    (cx: number, cy: number): Site => {
      const random = alea(`${seed}:cell:${cx},${cy}`);
      const centre = tuple(
        (cx + random()) * BIOME_CELL_SIZE,
        (cy + random()) * BIOME_CELL_SIZE
      );
      return {
        centre: Vector.create(...centre),
        biome: nearestBiome(
          fbm(moisture, ...centre, CLIMATE),
          fbm(fertility, ...centre, CLIMATE)
        ),
      };
    },
    (cx, cy) => `${cx},${cy}`,
    MAX_CACHED
  );

  const blockAt = memoize(
    (bx: number, by: number): Block => {
      // The bounds of everywhere the warp can move the block's tiles to.
      const low = Vector.create(bx, by).multiply(BLOCK_SIZE).sub(WARP_STRENGTH);
      const high = low.copy().add(BLOCK_SIZE + 2 * WARP_STRENGTH);
      const corners = [
        low,
        high,
        Vector.create(low.x(), high.y()),
        Vector.create(high.x(), low.y()),
      ];

      const cx = Math.floor((bx * BLOCK_SIZE) / BIOME_CELL_SIZE);
      const cy = Math.floor((by * BLOCK_SIZE) / BIOME_CELL_SIZE);
      const around = NEIGHBOURS.map(([dx, dy]) => siteAt(cx + dx, cy + dy));
      // Every point in the bounds has some site at least this near, so one
      // whose closest approach to them is further is never the nearest.
      const reach = Math.min(
        ...around.map(({ centre }) =>
          Math.max(...corners.map(corner => centre.sqrDistTo(corner)))
        )
      );
      const sites = around.filter(
        ({ centre }) =>
          centre.sqrDistTo(centre.copy().clamp(low, high)) <= reach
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

  return (x, y) => {
    const block = blockAt(
      Math.floor(x / BLOCK_SIZE),
      Math.floor(y / BLOCK_SIZE)
    );
    // Well inside a biome, so there is no need to warp or search.
    if (block.biome != null) return block.biome;

    const point = Vector.create(
      x + fbm(warpX, x, y, WARP) * WARP_STRENGTH,
      y + fbm(warpY, x, y, WARP) * WARP_STRENGTH
    );

    // Each distance is worked out once, as this runs for many tiles.
    return block.sites
      .map(({ centre, biome }) => tuple(point.sqrDistTo(centre), biome))
      .reduce((best, site) => (site[0] < best[0] ? site : best))[1];
  };
};
