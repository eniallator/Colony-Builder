// Piles: a stone slab to work on, bare or with a heap on it. The heap is the
// same whatever the pile holds. Sprites `pile` and `pile_filled`.

import { fromAscii, TILE, type Pixels } from "../core.ts";
import { PALETTE } from "../palette.ts";
import { stamp, type Placement } from "./compose.ts";
import { still, type Sprite } from "./define.ts";

const { tan, cream, clay, sage } = PALETTE.pile;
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

// A shard, a block, a ball and a bar, each its own colour, lit from the top
// left.
const SHARD = ["..l..", ".llm.", ".llmd", "llmmd", "mmmdd"];
const BLOCK = ["llll", "lmmm", "lmmd", "dddd"];
const BALL = [".ll.", "llmd", "lmdd", ".dd."];
const BAR = ["lllll", "mdddd"];

/** Colours running dark to light. */
type Ramp = readonly [dark: string, mid: string, light: string];

// Back to front, the tallest in the middle.
const HEAP: readonly (readonly [Placement, Ramp])[] = [
  [[SHARD, 5, 4], tan],
  [[BLOCK, 3, 7], cream],
  [[BALL, 9, 6], clay],
  [[BAR, 5, 10], sage],
];

/** The legend of a shape drawn in `ramp`. */
const shaded = ([d, m, l]: Ramp) => ({ d, m, l });

const bare = (): Pixels =>
  fromAscii(SLAB, { o: PALETTE.outline, k: deep, d: dark, m: mid, l: light });

const heaped = (): Pixels => {
  const s = bare();
  // The heap's shadow on the slab, down and to the right, away from the light.
  for (const [[rows, x, y]] of HEAP) {
    stamp(s, rows, shaded([dark, dark, dark]), [x + 1, y + 1]);
  }
  for (const [[rows, x, y], ramp] of HEAP) {
    stamp(s, rows, shaded(ramp), [x, y]);
  }
  return s;
};

// The art fills the tile, so it rests on the tile's bottom edge, a little below
// its lowest pixel.
const pile = (name: string, art: Pixels, colour: string): Sprite =>
  still(name, art, { ground: TILE, colour });

export const piles: Sprite[] = [
  pile("pile", bare(), PALETTE.flat.pile.empty),
  pile("pile_filled", heaped(), PALETTE.flat.pile.filled),
];
