import { idxToPos, type Pos } from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import type { NoiseFunction3D } from "simplex-noise";
import { vector } from "vectyped/functional";

import { fbm, type FbmOptions } from "./noise.ts";

// Splits the world by a noise into `count` equal shares, giving the one at a
// position.
export const createShareAt = (
  noise: NoiseFunction3D,
  shape: FbmOptions,
  { side, step }: { side: number; step: number },
  count: number
): ((pos: Pos) => number) => {
  const noiseAt = (pos: Pos) => fbm(noise, pos, shape);

  const samples = Array.from({ length: side ** 2 }, (_, i) =>
    noiseAt(
      pipe(idxToPos(i, side), vector.sub(side / 2), vector.multiply(step))
    )
  ).sort((a, b) => a - b);

  const bucket = (i: number) => Math.floor((i * count) / samples.length);
  const cuts = samples.filter((_, i) => i > 0 && bucket(i) > bucket(i - 1));

  return pos => {
    const value = noiseAt(pos);
    return cuts.reduce((n, cut) => n + (value >= cut ? 1 : 0), 0);
  };
};
