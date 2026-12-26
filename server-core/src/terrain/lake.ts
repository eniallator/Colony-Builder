import {
  getWorldConfig,
  type Biome,
  type Pos,
  type Tile,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { memoize } from "niall-utils/data";

import { seededNoise } from "./noise.ts";
import { createShareAt } from "./share.ts";

// Which of its biome's lake tiles a lake at a position is made of.
export const createLakeTileAt = (
  seed: string
): ((pos: Pos, biome: Biome) => Tile) => {
  const {
    lake: { kind, kindSampleSide, kindSampleStep },
    biomes: { definitions },
  } = getWorldConfig().generation;
  const noise = seededNoise(seed, "lake-kind");
  const shareOf = memoize(
    (count: number) =>
      createShareAt(
        noise,
        kind,
        { side: kindSampleSide, step: kindSampleStep },
        count
      ),
    count => count.toString()
  );

  return (pos, biome) => {
    const { lakeTiles } = definitions[biome];
    const share = lakeTiles.length > 1 ? shareOf(lakeTiles.length)(pos) : 0;
    return lakeTiles[share] ?? raise(new Error(`${biome} has no lake tiles`));
  };
};
