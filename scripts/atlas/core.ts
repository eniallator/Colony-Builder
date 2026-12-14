// Low-level pixel drawing helpers. A "sprite" is a 16-wide RGBA Uint8Array,
// 16 pixels tall by default or a whole number of tiles taller (see `blank`).

import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { idxToPos, posToIdx, type Pos } from "../../shared/src/geometry/pos.ts";

export const TILE = 16;

/** A 16-wide RGBA pixel buffer, a whole number of tiles tall. */
export type Pixels = Uint8Array;
/** A pixel to paint, with its `#rrggbb` colour. */
export type Dot = readonly [at: Pos, colour: string];
/** The `#rrggbb` colour of each character of an ASCII drawing. */
export type Legend = Readonly<Record<string, string>>;
export type Rng = () => number;
/** Where a pixel of a tile moves to. */
export type Mapping = (pos: Pos) => Pos;
/** Paints one pixel of a buffer. */
export type Plot = (s: Pixels, pos: Pos, colour: string) => void;

/** The steps to the four pixels sharing an edge with one. */
export const NEIGHBOURS: readonly Pos[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** The channel value at `index` of a pixel buffer, 0 past its end. */
export const byteAt = (s: Pixels, index: number): number => s[index] ?? 0;

/** Where the pixel at `pos` starts in a buffer `width` pixels across. */
export const pixelAt = (pos: Pos, width = TILE): number =>
  posToIdx(pos, width) * 4;

/** How many tiles tall a sprite buffer `cols` tiles wide is. */
export const tilesTall = (s: Pixels, cols = 1): number =>
  s.length / (TILE * TILE * cols * 4);

export const hex = (h: string): [r: number, g: number, b: number] => {
  const channel = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return [channel(1), channel(3), channel(5)];
};

/** FNV-1a. Seeds are derived from sprite names so new sprites never collide. */
export const hash = (str: string): number => {
  let h = 0x811c9dc5;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return h >>> 0;
};

export const mulberry32 =
  (seed: number): Rng =>
  () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

/** A transparent sprite buffer `tall` tiles high (taller than 1 for structures). */
export const blank = (tall = 1): Pixels =>
  new Uint8Array(TILE * TILE * tall * 4);

export const put = (s: Pixels, pos: Pos, colour: string, alpha = 255): void => {
  if (!vector.inBounds(pos, [TILE, TILE * tilesTall(s)], 0)) return;
  s.set([...hex(colour), alpha], pixelAt(pos));
};
/** Like `put`, but wraps around the edges so terrain stays tileable. */
export const putWrap: Plot = (s, pos, colour) => {
  put(s, pipe(pos, vector.positiveMod(TILE)), colour);
};

export const rect = (s: Pixels, pos: Pos, size: Pos, colour: string): void => {
  const [width, height] = size;
  for (let i = 0; i < width * height; i++)
    put(s, vector.add(pos, idxToPos(i, width)), colour);
};

export const fill = (colour: string): Pixels => {
  const s = blank();
  rect(s, [0, 0], [TILE, TILE], colour);
  return s;
};

/**
 * Draws an ASCII sprite. '.' is transparent; every other character is looked
 * up in `legend`. Throws on ragged rows or unknown characters, so a typo fails
 * loudly instead of drawing garbage.
 */
export const fromAscii = (rows: readonly string[], legend: Legend): Pixels => {
  if (rows.length !== TILE) throw new Error(`ascii sprite needs ${TILE} rows`);
  const s = blank();
  rows.forEach((row, y) => {
    if (row.length !== TILE)
      throw new Error(
        `row ${y} is ${row.length} wide, expected ${TILE}: "${row}"`
      );
    Array.from(row).forEach((ch, x) => {
      if (ch === ".") return;
      const colour = legend[ch];
      if (colour == null) throw new Error(`no legend entry for "${ch}"`);
      put(s, [x, y], colour);
    });
  });
  return s;
};

/** Rounded box with a 1px outline and simple top-left lighting. */
export const roundBox = (
  s: Pixels,
  pos: Pos,
  size: Pos,
  {
    fillC,
    hi,
    lo,
    outline,
  }: { fillC: string; hi: string; lo: string; outline: string }
): void => {
  const [w, h] = size;
  for (let i = 0; i < w * h; i++) {
    const at = idxToPos(i, w);
    const [xx, yy] = at;
    const edgeX = xx === 0 || xx === w - 1;
    const edgeY = yy === 0 || yy === h - 1;
    if (edgeX && edgeY) continue;
    const colour =
      edgeX || edgeY
        ? outline
        : yy === h - 2 || xx === w - 2
          ? lo
          : yy === 1 || xx === 1
            ? hi
            : fillC;
    put(s, vector.add(pos, at), colour);
  }
};

/** Maps each source pixel to a destination pixel. */
export const remap = (s: Pixels, mapping: Mapping): Pixels => {
  const out = blank();
  for (let i = 0; i < TILE * TILE; i++) {
    const from = idxToPos(i, TILE);
    const start = pixelAt(from);
    out.set(s.subarray(start, start + 4), pixelAt(mapping(from)));
  }
  return out;
};

/** `pos` mirrored across the tile, for something `width` pixels wide. */
export const mirrorX = (pos: Pos, width = 1): Pos =>
  pipe(pos, vector.multiply([-1, 1]), vector.add([TILE - width, 0]));

export const ROTATE = {
  cw: ([x, y]) => [TILE - 1 - y, x],
  ccw: ([x, y]) => [y, TILE - 1 - x],
  half: pos => pipe(pos, vector.multiply(-1), vector.add(TILE - 1)),
} satisfies Record<string, Mapping>;
