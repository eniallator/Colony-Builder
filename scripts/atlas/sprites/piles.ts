// Piles: a stone slab to work on. What a pile makes is drawn on it by the game.
// Sprite `pile`.

import { fromAscii, TILE, type Pixels } from "../core.ts";
import { PALETTE } from "../palette.ts";
import { still, type Sprite } from "./define.ts";

const [deep, dark, mid, light] = PALETTE.stone;

// Seen from the tilted camera: its flat top, then its front edge. `o` is the
// outline, and `k`, `d`, `m` and `l` the stone from darkest to lightest.
const SLAB = [
  "................",
  "................",
  "..oooooooooo....",
  ".ollllllllllooo.",
  ".olmmmmmmmmmmmdo",
  "olmmmmmmmmmmmmdo",
  "olmmmmmmmmmmmmdo",
  "olmmmmmmmmmmmmdo",
  "olmmmmmmmmmmmmdo",
  "olmmmmmmmmmmmmdo",
  "olmmmmmmmmmmmdo.",
  "odddddddddddddo.",
  "okddddddddddkko.",
  ".ookkkkkkkkkoo..",
  "...ooooooooo....",
  "................",
];

const slab = (): Pixels =>
  fromAscii(SLAB, { o: PALETTE.outline, k: deep, d: dark, m: mid, l: light });

// How high the item being made stands, above the slab's lower edge.
const ITEM_RAISE = 5;

// The art fills the tile, so it rests on the tile's bottom edge, a little below
// its lowest pixel.
export const piles: Sprite[] = [
  still("pile", slab(), {
    ground: TILE,
    colour: PALETTE.flat.pile,
    raise: ITEM_RAISE,
  }),
];
