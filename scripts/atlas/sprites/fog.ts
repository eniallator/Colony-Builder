// The fog drawn where the world isn't known: a tile of it, and dithered veils of
// it the renderer lays over the known ground beside it so the world fades out.
// Not game content, so `pnpm atlas:check` doesn't require them.

import { clamp, positiveMod } from "niall-utils/math";

import {
  blank,
  hash,
  hex,
  mod,
  mulberry32,
  put,
  TILE,
  type Pixels,
} from "../core.ts";
import { PALETTE } from "../palette.ts";
import { still } from "./define.ts";

const [DEEP, , BASE, , LIGHT] = PALETTE.fog;

/** The Bayer 4x4 thresholds, so a veil's pixels are spread evenly. */
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;
const BAYER_SIDE = BAYER.length;
const BAYER_STEPS = BAYER_SIDE ** 2;

/** How many of the veils there are, from the thickest to the thinnest. */
export const FOG_VEILS = 3;

/**
 * A soft cloud of `tone`, wrapped round the tile's edges so it tiles. Its rim
 * is dithered with a checkerboard, so it fades into what is beneath.
 */
const cloud = (
  s: Pixels,
  [cx, cy]: readonly [number, number],
  [rx, ry]: readonly [number, number],
  tone: string
) => {
  for (let y = cy - ry - 2; y <= cy + ry + 2; y++) {
    for (let x = cx - rx - 2; x <= cx + rx + 2; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      const isRim = d > 1 && d <= 1.45 && (x + y) % 2 === 0;
      if (d <= 1 || isRim) put(s, mod(x), mod(y), tone);
    }
  }
};

const fogTile = (): Pixels => {
  const s = blank();
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) put(s, x, y, BASE);
  }
  // Light drifts of cloud above darker hollows, none the same size.
  cloud(s, [4, 4], [5, 3], LIGHT);
  cloud(s, [12, 11], [4, 3], LIGHT);
  cloud(s, [11, 3], [3, 2], DEEP);
  cloud(s, [3, 12], [4, 2], DEEP);
  return s;
};

/** The fog's base tone on the pixels the `step`th veil covers, the rest clear. */
const veil = (step: number): Pixels => {
  const covered = (BAYER_STEPS * (FOG_VEILS + 1 - step)) / (FOG_VEILS + 1);
  const s = blank();
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const threshold = BAYER[y % BAYER_SIDE]?.[x % BAYER_SIDE] ?? 0;
      if (threshold < covered) put(s, x, y, BASE);
    }
  }
  return s;
};

/** Cells across the coarsest layer of cloud, which each finer layer doubles. */
const CLOUD_CELLS = 4;
const CLOUD_LAYERS = 3;

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth noise over a grid of `values`, `cells` square, which wraps round. */
const wrappedNoise = (
  values: readonly number[],
  cells: number,
  x: number,
  y: number
): number => {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const at = (dx: number, dy: number) =>
    values[
      positiveMod(top + dy, cells) * cells + positiveMod(left + dx, cells)
    ] ?? 0;
  const across = smooth(x - left);
  return lerp(
    lerp(at(0, 0), at(1, 0), across),
    lerp(at(0, 1), at(1, 1), across),
    smooth(y - top)
  );
};

/**
 * Cloud for the fog zoomed too far out for its tile: a pixel to each tile, the
 * map `side` tiles square and seamless so it repeats (`side` is a multiple of
 * the Bayer scatter's width). Soft drifts of the palette's fog tones, dithered
 * where one steps to the next, so it is as pixelated as the ground.
 */
export const cloudMap = (side: number): Pixels => {
  const random = mulberry32(hash("fog-clouds"));
  const layers = Array.from({ length: CLOUD_LAYERS }, (_, i) => {
    const cells = CLOUD_CELLS * 2 ** i;
    return {
      cells,
      weight: 0.5 ** i,
      values: Array.from({ length: cells ** 2 }, random),
    };
  });
  const total = layers.reduce((sum, { weight }) => sum + weight, 0);

  const steps = PALETTE.fog.length - 1;
  const pixels = new Uint8Array(side ** 2 * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const height = layers.reduce(
        (sum, { cells, weight, values }) =>
          sum +
          (wrappedNoise(
            values,
            cells,
            ((x + 0.5) / side) * cells,
            ((y + 0.5) / side) * cells
          ) *
            weight) /
            total,
        0
      );
      // The noise sits about the middle, so stretch it over every tone.
      const level = clamp((height - 0.25) * 2, 0, 1) * steps;
      const lower = Math.floor(level);
      // Between two tones, the nearer one scatters over the other.
      const threshold =
        ((BAYER[y % BAYER_SIDE]?.[x % BAYER_SIDE] ?? 0) + 0.5) / BAYER_STEPS;
      const step = lower + (level - lower > threshold ? 1 : 0);
      pixels.set([...hex(PALETTE.fog[step] ?? DEEP), 255], (y * side + x) * 4);
    }
  }
  return pixels;
};

export const fog = [
  still("fog", fogTile()),
  // `fog_veil_1` is the thickest, and the last the thinnest.
  ...Array.from({ length: FOG_VEILS }, (_, i) =>
    still(`fog_veil_${i + 1}`, veil(i + 1))
  ),
];
