// Terrain tiles: shapes drawn by hand and laid out on a base colour, with no
// per-pixel noise. Each must tile seamlessly, so shapes stay inside the tile
// (any variant can sit beside any other) unless every variant shares them, as
// with the water. To add a tile: draw its shapes, lay them out and add one line
// to the `terrain` list at the bottom. Sprite name must equal the Tile id.

import { vector } from "vectyped/functional";

import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  blank,
  fill,
  put,
  putWrap,
  TILE,
  type Legend,
  type Rng,
} from "../core.ts";
import { PALETTE } from "../palette.ts";
import { stamp, type Placement } from "./compose.ts";
import { animated, variants, type SpriteMeta } from "./define.ts";

type Layout = readonly Placement[];
type Ramp = readonly [dark: string, mid: string, light: string, high: string];

// A `base` tile with shapes on it. `layout` is [[rows, at], ...].
const scatter = (base: string, legend: Legend, layout: Layout) => {
  const s = fill(base);
  for (const [rows, at] of layout)
    stamp(s, rows, legend, at, { plot: putWrap });
  return s;
};

// A tile with one variant per layout, using a ramp's usual shading letters.
const scattered = (
  name: string,
  [d, m, l, h]: Ramp,
  layouts: readonly Layout[],
  extras: Legend = {},
  meta: SpriteMeta = {}
) =>
  variants(
    name,
    layouts,
    (_rng, layout) => scatter(m, { d, m, l, h, ...extras }, layout),
    meta
  );

// Broad, soft patches of a tone close to the base. Terrain is mostly these,
// with only the odd detail, so it stays quiet when zoomed out.
const BROAD = [
  "...qqqqq....",
  ".qqqqqqqqq..",
  "qqqqqqqqqqqq",
  ".qqqqqqqqqq.",
  "....qqqqq...",
];
const SMALL = ["..qqqq..", "qqqqqqq.", ".qqqqqqq", "..qqqq.."];
// The same patch in the lighter tone.
const lighter = (rows: readonly string[]) =>
  rows.map(row => row.replaceAll("q", "r"));
const BROAD_LIGHT = lighter(BROAD);
const SMALL_LIGHT = lighter(SMALL);
// The legend letters of a terrain's [darker, lighter] patch tones.
const patches = ([q, r]: readonly [darker: string, lighter: string]) => ({
  q,
  r,
});

// Grass: patches, with an occasional tuft and a rare flower.
const TUFT = ["l...l", ".l.l.", ".dld."];
const SPRIG = ["l.l", ".d."];
const FLOWER = [".f.", "fhf", ".d."];
const GRASS_LAYOUTS: readonly Layout[] = [
  [
    [BROAD, [1, 3]],
    [SPRIG, [10, 11]],
  ],
  [
    [SMALL_LIGHT, [7, 2]],
    [TUFT, [3, 10]],
  ],
  [[BROAD_LIGHT, [3, 8]]],
  [
    [SMALL, [1, 2]],
    [SMALL, [7, 10]],
  ],
  [
    [TUFT, [9, 3]],
    [SMALL, [2, 9]],
  ],
  [
    [BROAD, [2, 9]],
    [SMALL_LIGHT, [7, 1]],
  ],
  [
    [SMALL_LIGHT, [2, 5]],
    [SPRIG, [11, 11]],
  ],
  [
    [BROAD_LIGHT, [1, 2]],
    [FLOWER, [10, 10]],
  ],
];

// Sand: drifts, with an occasional wind ripple (a lit crest over its own
// shadow) and a rare shell.
const RIPPLE = ["..llll..", "llddddll", "dd....dd"];
const SHORT_RIPPLE = [".lll.", "ldddl", "d...d"];
const SHELL = ["hh.", ".dd"];
const SAND_LAYOUTS: readonly Layout[] = [
  [
    [BROAD, [1, 3]],
    [SHORT_RIPPLE, [9, 11]],
  ],
  [
    [SMALL_LIGHT, [2, 2]],
    [RIPPLE, [6, 9]],
  ],
  [[BROAD_LIGHT, [3, 8]]],
  [
    [SMALL, [1, 2]],
    [SMALL_LIGHT, [7, 10]],
  ],
  [
    [RIPPLE, [2, 3]],
    [SMALL, [7, 10]],
  ],
  [
    [BROAD, [2, 9]],
    [SMALL_LIGHT, [8, 2]],
  ],
  [
    [SMALL, [8, 4]],
    [SMALL_LIGHT, [1, 9]],
  ],
  [
    [BROAD_LIGHT, [1, 2]],
    [SHELL, [10, 11]],
  ],
];

// Stone: patches of rock, with an occasional boulder, pebble or crack.
const BOULDER = [
  "...lll...",
  ".lllllm..",
  "llllmmmd.",
  "llmmmmddd",
  ".ddddddd.",
];
const SLAB = [".llll..", "llllmd.", "lmmmmdd", ".ddddd."];
const PEBBLE = [".ll.", "lmmd", ".dd."];
// A crack catches the light on its lower lip.
const CRACK = ["dd....", "lld...", "..ld..", "...ldd", "....ll"];
const STONE_LAYOUTS: readonly Layout[] = [
  [
    [BOULDER, [2, 3]],
    [SMALL, [7, 10]],
  ],
  [
    [BROAD, [2, 8]],
    [SMALL_LIGHT, [7, 2]],
  ],
  [
    [CRACK, [8, 3]],
    [SMALL, [1, 10]],
  ],
  [
    [BROAD_LIGHT, [1, 2]],
    [PEBBLE, [10, 11]],
  ],
  [
    [SLAB, [7, 9]],
    [SMALL_LIGHT, [1, 2]],
  ],
  [
    [BROAD, [3, 2]],
    [SMALL, [2, 10]],
  ],
  [
    [BROAD_LIGHT, [2, 9]],
    [SMALL, [8, 2]],
  ],
  [
    [SMALL, [1, 5]],
    [SMALL_LIGHT, [8, 10]],
  ],
];

// Marsh: murky patches, with an occasional tussock or wet hollow, both in tones
// near the ground's so they stay quiet.
const TUSSOCK = ["..h.h..", ".hlhlhlh", "llllllll", ".dlddld.", "..qqqq.."];
const CLUMP = [".h.h.", "hlhlh", "dllld", ".qqq."];
const HOLLOW = ["..qqqq..", ".qqqqqq.", "..rrrr.."];
// Mostly bare, so what stands on it doesn't crowd the ground.
const MARSH_LAYOUTS: readonly Layout[] = [
  [
    [TUSSOCK, [2, 3]],
    [SMALL, [7, 10]],
  ],
  [
    [HOLLOW, [6, 11]],
    [CLUMP, [3, 8]],
  ],
  [[BROAD, [2, 9]]],
  [[BROAD, [1, 2]]],
  [
    [SMALL, [8, 9]],
    [SMALL_LIGHT, [2, 4]],
  ],
  [
    [BROAD_LIGHT, [3, 8]],
    [SMALL, [1, 1]],
  ],
  [[SMALL, [2, 3]]],
  [
    [SMALL_LIGHT, [8, 2]],
    [SMALL, [1, 9]],
  ],
];

// Moss: deep shade and light through the canopy, with an occasional frond.
const FROND = [
  "..ll...",
  ".llll..",
  "lllldl.",
  "llldlld",
  ".ldlld.",
  "..ddd..",
];
const LEAF = [".ll.", "llld", ".dd."];
const MOSS_LAYOUTS: readonly Layout[] = [
  [
    [FROND, [2, 2]],
    [SMALL, [7, 10]],
  ],
  [
    [BROAD, [2, 8]],
    [LEAF, [10, 2]],
  ],
  [
    [SMALL_LIGHT, [2, 2]],
    [SMALL, [7, 9]],
  ],
  [
    [FROND, [7, 8]],
    [SMALL, [1, 2]],
  ],
  [
    [BROAD_LIGHT, [1, 3]],
    [LEAF, [3, 11]],
  ],
  [
    [BROAD, [3, 2]],
    [SMALL_LIGHT, [2, 10]],
  ],
  [
    [FROND, [8, 2]],
    [SMALL_LIGHT, [1, 10]],
  ],
  [
    [BROAD, [1, 9]],
    [SMALL, [6, 2]],
  ],
];

// Snow: patches, with an occasional long ridge of wind-packed snow, a lit crest
// over its own shadow.
const RIDGE = ["..lllllll..", "lldddddddll", "dd.......dd"];
const SNOW_LAYOUTS: readonly Layout[] = [
  [
    [BROAD, [1, 2]],
    [RIDGE, [2, 10]],
  ],
  [
    [SMALL_LIGHT, [2, 1]],
    [RIDGE, [3, 6]],
  ],
  [[BROAD_LIGHT, [3, 8]]],
  [
    [SMALL, [1, 2]],
    [RIDGE, [2, 5]],
    [SMALL_LIGHT, [9, 11]],
  ],
  [
    [RIDGE, [2, 3]],
    [SMALL, [7, 10]],
  ],
  [
    [BROAD, [2, 9]],
    [SMALL_LIGHT, [8, 2]],
  ],
  [
    [SMALL, [8, 4]],
    [SMALL_LIGHT, [1, 9]],
  ],
  [
    [BROAD_LIGHT, [1, 2]],
    [RIDGE, [3, 11]],
  ],
];

// Ice: smooth patches, with the odd diagonal glint across them.
const GLINT = ["ll"];
const STREAK = ["ll....", ".ll...", "..ll..", "...ll."];
const SHORT_STREAK = ["ll..", ".ll.", "..ll"];
const ICE_LAYOUTS: readonly Layout[] = [
  [
    [BROAD, [3, 1]],
    [STREAK, [3, 3]],
  ],
  [
    [SMALL_LIGHT, [2, 2]],
    [SHORT_STREAK, [9, 8]],
  ],
  [
    [BROAD_LIGHT, [8, 3]],
    [STREAK, [2, 9]],
  ],
  [
    [SMALL, [2, 1]],
    [SHORT_STREAK, [10, 3]],
    [GLINT, [3, 12]],
  ],
  [[BROAD, [2, 9]]],
  [
    [SMALL, [1, 2]],
    [SMALL_LIGHT, [9, 9]],
  ],
  [
    [BROAD_LIGHT, [1, 2]],
    [SHORT_STREAK, [9, 10]],
  ],
  [
    [SMALL_LIGHT, [8, 2]],
    [SMALL, [2, 9]],
    [STREAK, [6, 6]],
  ],
];

// Basalt: patches, with the odd knob of rock or a split in it.
const KNOB = [".lll.", "lllmd", ".ddd."];
const SPLIT = ["d...", ".dh.", "..dd"];
// Red clay: patches, with the odd band of strata or scatter of grit.
const STRATA = ["lllllll.....", "ddddddddlll.", ".....ddddddd"];
const GRIT = [".ll.", "lmmd", ".dd."];

// The layouts of a rocky ground with two signature shapes.
const rocky = (
  first: readonly string[],
  second: readonly string[]
): readonly Layout[] => [
  [
    [BROAD, [1, 3]],
    [first, [9, 10]],
  ],
  [
    [SMALL_LIGHT, [7, 2]],
    [second, [2, 9]],
  ],
  [[BROAD_LIGHT, [3, 8]]],
  [
    [SMALL, [1, 2]],
    [SMALL, [7, 10]],
  ],
  [
    [first, [3, 3]],
    [SMALL, [2, 9]],
  ],
  [
    [BROAD, [2, 9]],
    [SMALL_LIGHT, [7, 1]],
  ],
  [[SMALL_LIGHT, [2, 5]]],
  [
    [BROAD_LIGHT, [1, 2]],
    [second, [8, 10]],
  ],
];

// Ore deposits: rocks shot through with the ore (A, B, C = light to dark) and
// its stain (S), so the item clearly comes out of them. Patches come first in
// each layout so the rocks lie on top of them.
const ORE_BOULDER = [
  "...hhh...",
  ".hAAllm..",
  "hABBmAAd.",
  "lmCCSBBCd",
  ".ddddddd.",
];
const ORE_SLAB = [".hhhl..", "hAAlmd.", "lBCSAAd", ".ddBCd."];
const ORE_PEBBLE = [".AB.", "lBCd", ".dd."];
const ORE_LAYOUTS: readonly Layout[] = [
  [
    [SMALL, [1, 8]],
    [SMALL_LIGHT, [8, 2]],
    [ORE_BOULDER, [1, 1]],
    [ORE_PEBBLE, [11, 4]],
    [ORE_SLAB, [8, 10]],
  ],
  [
    [BROAD, [1, 1]],
    [ORE_SLAB, [8, 3]],
    [ORE_BOULDER, [2, 8]],
    [ORE_PEBBLE, [11, 12]],
  ],
  [
    [BROAD_LIGHT, [3, 3]],
    [ORE_SLAB, [1, 2]],
    [ORE_PEBBLE, [2, 8]],
    [ORE_BOULDER, [6, 9]],
  ],
  [
    [SMALL, [8, 8]],
    [SMALL_LIGHT, [1, 4]],
    [ORE_PEBBLE, [2, 2]],
    [ORE_BOULDER, [6, 1]],
    [ORE_SLAB, [1, 9]],
  ],
];

// A deposit of an ore, bedded in the same ground as plain stone.
const deposit = (
  name: string,
  {
    ore: [C, B, A],
    stain: S,
  }: {
    ore: readonly [dark: string, mid: string, light: string];
    stain: string;
  }
) =>
  scattered(name, PALETTE.stone, ORE_LAYOUTS, {
    ...patches(PALETTE.patch.stone),
    A,
    B,
    C,
    S,
  });

// Liquids: still patches of depth, with shapes drifting over them.
const WAVE = [".llll.", "ll..ll"];
const LIQUID_PATCHES: Layout = [
  [BROAD, [0, 9]],
  [SMALL_LIGHT, [8, 1]],
];
const WATER_WAVES: Layout = [
  [WAVE, [1, 3]],
  [GLINT, [11, 12]],
];
// Sulfur has bubbles in place of waves.
const BUBBLE = [".l.", "lhl", ".l."];
const RING = [".l.", "l.l", ".l."];
const SULFUR_BUBBLES: Layout = [
  [BUBBLE, [3, 3]],
  [["l"], [10, 7]],
  [RING, [11, 11]],
];

// Shapes slide 4px per frame -> a seamless 4-frame loop.
const drifting =
  (base: string, legend: Legend, shapes: Layout) =>
  (_rng: Rng, frame: number) =>
    scatter(base, legend, [
      ...LIQUID_PATCHES,
      ...shapes.map(([rows, at]): Placement => [
        rows,
        vector.add(at, [frame * 4, 0]),
      ]),
    ]);

const water = () => {
  const [d, m, l] = PALETTE.water;
  return drifting(m, { d, l, ...patches(PALETTE.patch.water) }, WATER_WAVES);
};

const sulfurPool = () => {
  const [q, m, l, h] = PALETTE.sulfurPool;
  // Both patch tones are the same dark one.
  return drifting(m, { l, h, q, r: q }, SULFUR_BUBBLES);
};

// A tile with every pixel coloured by where it is.
const painted = (colourAt: (pos: Pos) => string) => {
  const s = blank();
  for (let i = 0; i < TILE ** 2; i++) {
    const at = idxToPos(i, TILE);
    put(s, at, colourAt(at));
  }
  return s;
};

// Lava: plates of crust, with molten rock flowing along the seams between them.
const PLATES: readonly Pos[] = [
  [3, 3],
  [12, 7],
  [6, 12],
];
const lava = (_rng: Rng, frame: number) => {
  const [crust, crustEdge] = PALETTE.lava.crust;
  const [molten, hot, hottest] = PALETTE.lava.molten;
  const flow = [molten, hot, hottest, hot];

  return painted(pos => {
    // The nearest two plates, measured round the tile's edges.
    const [first, second] = PLATES.map((plate, idx) => {
      const dist = Math.hypot(
        ...vector
          .sub(pos, plate)
          .map(d => Math.min(Math.abs(d), TILE - Math.abs(d)))
      );
      return { dist, idx };
    }).toSorted((a, b) => a.dist - b.dist);
    const gap = (second?.dist ?? 0) - (first?.dist ?? 0);
    if (gap >= 2.2) return crust;
    if (gap >= 1) return crustEdge;
    const step = (first?.idx ?? 0) + (second?.idx ?? 0) + frame;
    return flow[step % flow.length] ?? molten;
  });
};

// Oil: thin marbled lines, a rainbow sheen over a faint ripple.
const oil = (_rng: Rng, frame: number) => {
  const { base, ripple, sheen } = PALETTE.oil;
  const [first, second] = sheen;
  // Which row of a wavy band a pixel is in, as the band runs along `along`.
  const band = (along: number, across: number, bend: number, phase: number) => {
    const wave = bend * Math.sin((2 * Math.PI * along) / TILE + phase);
    return (((across + wave) % TILE) + TILE) % TILE;
  };

  return painted(([x, y]) => {
    const drift = x + frame * 4;
    const lines = band(drift, y, 3, 0);
    if (lines >= 7 && lines < 8) {
      return drift % TILE < TILE / 2 ? first : second;
    }
    const cross = band(y + frame * 4, x, 2, 2);
    return cross >= 3 && cross < 4 && lines < 6 ? ripple : base;
  });
};

export const terrain = [
  scattered("grass", PALETTE.grass, GRASS_LAYOUTS, {
    ...patches(PALETTE.patch.grass),
    f: PALETTE.flower,
  }),
  scattered("sand", PALETTE.sand, SAND_LAYOUTS, patches(PALETTE.patch.sand)),
  scattered(
    "stone",
    PALETTE.stone,
    STONE_LAYOUTS,
    patches(PALETTE.patch.stone)
  ),
  scattered(
    "marsh",
    PALETTE.marsh,
    MARSH_LAYOUTS,
    patches(PALETTE.patch.marsh)
  ),
  scattered("moss", PALETTE.moss, MOSS_LAYOUTS, patches(PALETTE.patch.moss)),
  scattered("snow", PALETTE.snow, SNOW_LAYOUTS, patches(PALETTE.patch.snow)),
  scattered("ice", PALETTE.ice, ICE_LAYOUTS, patches(PALETTE.patch.ice)),
  deposit("iron_deposit", { ore: PALETTE.ore, stain: PALETTE.rust }),
  deposit("copper_deposit", { ore: PALETTE.copper, stain: PALETTE.verdigris }),
  scattered(
    "basalt",
    PALETTE.basalt,
    rocky(KNOB, SPLIT),
    patches(PALETTE.patch.basalt),
    { colour: PALETTE.flat.basalt }
  ),
  scattered(
    "red_clay",
    PALETTE.redClay,
    rocky(STRATA, GRIT),
    patches(PALETTE.patch.redClay)
  ),
  animated("water", 4, water(), { frameSec: 0.3 }),
  animated("lava", 4, lava, { frameSec: 0.3, colour: PALETTE.flat.lava }),
  animated("sulfur_pool", 4, sulfurPool(), { frameSec: 0.3 }),
  animated("oil", 4, oil, { frameSec: 0.3, colour: PALETTE.flat.oil }),
];
