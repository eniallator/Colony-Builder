// Buildings, two tiles each way. Sprites `<type>_up|down|left|right`, turned the
// way their ports run.

import { typedRange } from "niall-utils/data";

import { turnsOf, type Facing } from "../../../shared/src/geometry/facing.ts";
import { hex, TILE, type Mapping, type Pixels, type Point } from "../core.ts";
import { PALETTE } from "../palette.ts";
import { directional, type Sprite } from "./define.ts";

const SIDE = 2 * TILE;

/** Where a pixel of something facing right goes as it faces `facing`. */
const turned =
  (facing: Facing): Mapping =>
  (x, y) =>
    typedRange(turnsOf(facing)).reduce<Point>(
      ([px, py]) => [SIDE - 1 - py, px],
      [x, y]
    );

const rect = (
  s: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
  at: Mapping = turned("right")
): void => {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const [px, py] = at(x + i, y + j);
      s.set([...hex(colour), 255], (py * SIDE + px) * 4);
    }
  }
};

/** An outlined block, lit from the top left, with its corners left out. */
const block = (
  s: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  [lo, fill, hi]: readonly [string, string, string]
): void => {
  rect(s, x + 1, y, w - 2, h, PALETTE.outline);
  rect(s, x, y + 1, w, h - 2, PALETTE.outline);
  rect(s, x + 1, y + 1, w - 2, h - 2, fill);
  rect(s, x + 1, y + 1, w - 2, 1, hi);
  rect(s, x + 1, y + 1, 1, h - 2, hi);
  rect(s, x + 1, y + h - 2, w - 2, 1, lo);
  rect(s, x + w - 2, y + 1, 1, h - 2, lo);
};

const { barkDark, bark, barkLight, skin, ring } = PALETTE.log;
const WOOD = [barkDark, bark, barkLight] as const;
const SAWN = [ring, skin, skin] as const;

// A port facing right: a hatch in the top left tile's edge with an arrow running
// the way items do, here for the one going in.
const port = (s: Pixels, x: number, at: Mapping): void => {
  const { base, arrow } = PALETTE.belt;
  rect(s, x, 3, 6, 10, PALETTE.outline, at);
  rect(s, x + 1, 4, 4, 8, base, at);
  rect(s, x + 1, 5, 2, 2, arrow, at);
  rect(s, x + 2, 7, 2, 2, arrow, at);
  rect(s, x + 1, 9, 2, 2, arrow, at);
};

/** An open workshop: a boarded floor with posts at its corners. */
const carpenter = (facing: Facing): Pixels => {
  const s = new Uint8Array(SIDE * SIDE * 4);
  block(s, 1, 1, SIDE - 2, SIDE - 1, WOOD);
  for (const y of [8, 15, 22]) rect(s, 3, y, SIDE - 6, 1, barkDark);

  // The workbench: its top, then the front edge below it.
  block(s, 6, 6, 20, 11, SAWN);
  block(s, 6, 15, 20, 4, [barkDark, bark, bark]);
  // A saw on it: a handle, then its blade with teeth beneath.
  const [, steel, shine] = PALETTE.ore;
  block(s, 8, 9, 5, 6, WOOD);
  rect(s, 12, 10, 7, 3, PALETTE.outline);
  rect(s, 12, 11, 6, 1, shine);
  rect(s, 12, 12, 6, 1, steel);
  for (const x of [13, 15, 17]) rect(s, x, 13, 1, 1, PALETTE.outline);
  // The mallet which founded the workshop: its head across a handle.
  block(s, 21, 10, 3, 7, WOOD);
  block(s, 19, 7, 7, 5, [barkDark, barkLight, ring]);

  // Boards sawn and stacked.
  block(s, 6, 23, 10, 4, SAWN);
  block(s, 8, 20, 10, 4, SAWN);
  // A log waiting to be cut, showing the rings of its end.
  block(s, 19, 20, 7, 7, WOOD);
  block(s, 20, 21, 5, 4, SAWN);
  rect(s, 22, 22, 1, 2, ring);

  for (const x of [0, SIDE - 5]) {
    for (const y of [0, SIDE - 5]) block(s, x, y, 5, 5, WOOD);
  }
  port(s, 0, turned(facing));
  port(s, SIDE - 6, turned(facing));
  return s;
};

export const buildings: Sprite[] = [
  ...directional("carpenter", 1, carpenter, {
    cols: 2,
    // The art fills its tiles, so it rests on their bottom edge.
    ground: SIDE,
    colour: PALETTE.flat.carpenter,
  }),
];
