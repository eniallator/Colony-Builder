// Terrain tiles: shapes drawn by hand and laid out on a base colour, with no
// per-pixel noise. Each must tile seamlessly, so shapes stay inside the tile
// (any variant can sit beside any other) unless every variant shares them, as
// with the water. To add a tile: draw its shapes, lay them out and add one line
// to the `terrain` list at the bottom. Sprite name must equal the Tile id.

import { vector } from "vectyped/functional";

import { fill, putWrap, type Legend, type Rng } from "../core.ts";
import { PALETTE } from "../palette.ts";
import { stamp, type Placement } from "./compose.ts";
import { animated, variants } from "./define.ts";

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
  extras: Legend = {}
) =>
  variants(name, layouts, (_rng, layout) =>
    scatter(m, { d, m, l, h, ...extras }, layout)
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

// Water: still patches of depth, with one wave and its glint drifting over them.
const WAVE = [".llll.", "ll..ll"];
const WATER_PATCHES: Layout = [
  [BROAD, [0, 9]],
  [SMALL_LIGHT, [8, 1]],
];
const WATER_WAVES: Layout = [
  [WAVE, [1, 3]],
  [GLINT, [11, 12]],
];

// Waves slide 4px per frame -> a seamless 4-frame loop.
const water = (_rng: Rng, frame: number) => {
  const [d, m, l] = PALETTE.water;
  return scatter(m, { d, l, ...patches(PALETTE.patch.water) }, [
    ...WATER_PATCHES,
    ...WATER_WAVES.map(([rows, at]): Placement => [
      rows,
      vector.add(at, [frame * 4, 0]),
    ]),
  ]);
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
  animated("water", 4, water, { frameSec: 0.3 }),
];
