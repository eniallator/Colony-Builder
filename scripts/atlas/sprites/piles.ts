// Piles: a patch of ground cleared to bare earth, with or without a heap on it.
// The heap is the same whatever the pile holds. Sprites `pile` and
// `pile_filled`.

import { fromAscii, TILE, type Pixels } from "../core.ts";
import { PALETTE } from "../palette.ts";
import { stamp, type Placement } from "./compose.ts";
import { still, type Sprite } from "./define.ts";

const { earth, cream, slate, clay, sage } = PALETTE.pile;

// Ragged edged, with a few clods and stones.
const PATCH = [
  "................",
  "....mmmm........",
  "..mmmmmmmmmm....",
  "..mmdmmmmmmmmm..",
  ".mmmmmmmmmlmmmm.",
  ".mmmmmmmmmmmmmm.",
  ".mlmmmmmdmmmmmm.",
  ".mmmmmmmmmmmmmmm",
  "..mmmmmmmmmmmmmm",
  ".mmmmmmmmmmmlmm.",
  ".mmmdmmmmmmmmmm.",
  ".mmmmmmmmmdmmmm.",
  "..mmmlmmmmmmmm..",
  "..mmmmmmmmmmm...",
  "....mmmmm.mm....",
  "................",
];

// A shard, a block, a ball and a bar, each its own colour, lit from the top
// left.
const SHARD = ["..l...", ".llm..", ".llmm.", "llmmmd", "llmmdd", "mmmddd"];
const BLOCK = ["lllll", "lmmmm", "lmmmd", "lmmmd", "ddddd"];
const BALL = [".llm.", "llmmd", "lmmmd", "lmmdd", ".ddd."];
const BAR = ["llllll", "mddddd"];

/** Colours running dark to light. */
type Ramp = readonly [dark: string, mid: string, light: string];

// Back to front, the tallest in the middle.
const HEAP: readonly (readonly [Placement, Ramp])[] = [
  [[SHARD, 5, 2], slate],
  [[BLOCK, 2, 6], cream],
  [[BALL, 9, 6], clay],
  [[BAR, 5, 11], sage],
];

/** The legend of a shape drawn in `ramp`. */
const shaded = ([d, m, l]: Ramp) => ({ d, m, l });

const cleared = (): Pixels => fromAscii(PATCH, shaded(earth));

const heaped = (): Pixels => {
  const s = cleared();
  for (const [[rows, x, y], ramp] of HEAP) {
    stamp(s, rows, shaded(ramp), [x, y], { outline: PALETTE.outline });
  }
  return s;
};

// The art fills the tile, so it rests on the tile's bottom edge, a little below
// its lowest pixel.
const pile = (name: string, art: Pixels, colour: string): Sprite =>
  still(name, art, { ground: TILE, colour });

export const piles: Sprite[] = [
  pile("pile", cleared(), PALETTE.flat.pile.empty),
  pile("pile_filled", heaped(), PALETTE.flat.pile.filled),
];
