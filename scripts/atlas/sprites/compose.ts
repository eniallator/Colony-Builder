// Builds a sprite from overlapping outlined shapes ("chunks"), painted back to
// front. Handy for piles, stacks and clusters, where hand-typing one big ASCII
// grid would be error-prone. Each chunk is a small ASCII pattern: '.' is
// transparent, every other character comes from the legend. The 1px outline is
// added automatically around each chunk, so overlaps layer naturally.

import { vector } from "vectyped/functional";

import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  blank,
  NEIGHBOURS,
  put,
  type Legend,
  type Pixels,
  type Plot,
} from "../core.ts";

/** A chunk's rows and where its top left corner goes. */
export type Placement = readonly [rows: readonly string[], at: Pos];

/**
 * Paints one chunk (outline first, if there is one, then fill) with its top
 * left corner at `origin`. `plot` places each pixel: pass `putWrap` to carry a
 * chunk over the edges.
 */
export const stamp = (
  s: Pixels,
  rows: readonly string[],
  legend: Legend,
  origin: Pos,
  { outline, plot = put }: { outline?: string; plot?: Plot } = {}
): void => {
  const size: Pos = [rows[0]?.length ?? 0, rows.length];
  const filled = (at: Pos) =>
    vector.inBounds(at, size, 0) && rows[at[1]]?.[at[0]] !== ".";

  const [reachX, reachY] = vector.add(size, 2);
  for (let i = 0; outline != null && i < reachX * reachY; i++) {
    const at = vector.sub(idxToPos(i, reachX), 1);
    if (filled(at)) continue;
    const touches = NEIGHBOURS.some(step => filled(vector.add(at, step)));
    if (touches) plot(s, vector.add(origin, at), outline);
  }
  rows.forEach((row, y) => {
    Array.from(row).forEach((ch, x) => {
      if (ch === ".") return;
      const colour = legend[ch];
      if (colour == null) throw new Error(`no legend entry for "${ch}"`);
      plot(s, vector.add(origin, [x, y]), colour);
    });
  });
};

/** `layers` is [[rows, at], ...], painted in order (first = furthest back). */
export const compose = (
  layers: readonly Placement[],
  legend: Legend,
  outline?: string
): Pixels => {
  const s = blank();
  for (const [rows, at] of layers) {
    if (new Set(rows.map(r => r.length)).size !== 1)
      throw new Error(`chunk rows must all be the same width: ${rows}`);
    stamp(s, rows, legend, at, { outline });
  }
  return s;
};
