// Structures grown on the terrain: sprites are named after the structure id in
// shared/src/world/structure/types.ts (`tree`, `cactus`, ...). They rest on the
// ground at their bottom edge, so the renderer anchors them by that line.
//
// Mostly drawn from shapes rather than ASCII so the lit-from-the-top-left
// shading stays consistent; ferns, all thin fronds, are drawn by hand. Trees,
// cacti and ferns are shaded in the brighter steps of their ramp, with a soft
// outline in its darkest.

import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";

import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  blank,
  byteAt,
  NEIGHBOURS,
  pixelAt,
  put,
  TILE,
  type Legend,
  type Pixels,
  type Rng,
} from "../core.ts";
import { PALETTE } from "../palette.ts";
import { stamp } from "./compose.ts";
import { variants } from "./define.ts";

const {
  leaf,
  cactus,
  fern,
  mushroom,
  log,
  outline,
  flower,
  spruce,
  snowCap,
  crystal,
} = PALETTE;

type Ramp = readonly [dark: string, mid: string, light: string, high: string];
type Blob = readonly [centre: Pos, radius: number];
type Rect = readonly [corner: Pos, size: Pos];

interface TreeLook {
  blobs: readonly Blob[];
  trunk: { left: number; right: number; top: number };
  blossoms?: readonly Pos[];
}

interface CactusLook {
  parts: readonly Rect[];
  bloom: Pos;
}

// One toadstool of a mushroom (see `MUSHROOM_LOOKS`).
interface Toadstool {
  x: number;
  base: number;
  stalk: number;
  width: number;
  height: number;
}

// Adds a 1px outline around every opaque pixel's transparent neighbours.
const outlined = (s: Pixels, colour: string = outline) => {
  const height = s.length / (TILE * 4);
  const opaque = (at: Pos) =>
    vector.inBounds(at, [TILE, height], 0) && byteAt(s, pixelAt(at) + 3) > 0;
  const edge: Pos[] = [];
  for (let i = 0; i < TILE * height; i++) {
    const at = idxToPos(i, TILE);
    if (opaque(at)) continue;
    const touches = NEIGHBOURS.some(step => opaque(vector.add(at, step)));
    if (touches) edge.push(at);
  }
  for (const at of edge) put(s, at, colour);
  return s;
};

// Which of the 4 ramp steps a point lit from the top-left falls on.
const shade = (ramp: Ramp, lit: number) =>
  lit > 0.45 ? ramp[3] : lit > 0.05 ? ramp[2] : lit > -0.4 ? ramp[1] : ramp[0];
// A tree is 16x32: a canopy of overlapping blobs on a short trunk. Each look
// has its own silhouette (the first is the classic two-tier crown), so a grove
// is not a row of stamps. Every one stands with its foot on the bottom row.
const TREE_LOOKS: readonly TreeLook[] = [
  {
    // Round: a two-tier crown.
    blobs: [
      // [centre, radius], back to front.
      [[8, 14], 5.5],
      [[5, 16], 4.5],
      [[11, 16], 4.5],
      [[8, 8], 5.5],
    ],
    trunk: { left: 7, right: 8, top: 20 },
  },
  {
    // Tall and narrow: three tiers stacked like a fir.
    blobs: [
      [[8, 17], 4.8],
      [[8, 12], 5],
      [[8, 7.5], 4],
    ],
    trunk: { left: 7, right: 8, top: 21 },
  },
  {
    // Wide and bushy: a low crown on a thick trunk.
    blobs: [
      [[5, 18], 4],
      [[11, 18], 4],
      [[8, 15], 5.5],
      [[8, 10.5], 4.5],
    ],
    trunk: { left: 7, right: 9, top: 22 },
  },
  {
    // Lopsided and in blossom: a crown leaning left.
    blobs: [
      [[6, 13], 5.5],
      [[11, 17], 4],
      [[12, 10.5], 3.5],
      [[7, 7], 5],
    ],
    trunk: { left: 7, right: 8, top: 20 },
    // Where each flower starts, on the lit side of the crown.
    blossoms: [
      [4, 5],
      [8, 10],
      [4, 13],
    ],
  },
];
const TREE_BASE = 31;

// A flower two pixels wide, starting at `at`.
const bloomAt = (s: Pixels, at: Pos) => {
  put(s, at, flower);
  put(s, vector.add(at, [1, 0]), flower);
};

// The frontmost blob over a pixel, each with an evenly scalloped edge.
const blobAt = (blobs: readonly Blob[], pos: Pos) =>
  blobs.findLast(([centre, radius]) => {
    const offset = vector.sub(pos, centre);
    const scallop = 0.55 * Math.sin(6 * vector.getAngle(offset));
    return vector.getMagnitude(offset) <= radius + scallop;
  });

const tree = (_rng: Rng, { blobs, trunk, blossoms = [] }: TreeLook) => {
  const s = blank(2);

  // Trunk: lit left edge, shaded right edge (and the middle, if it is thicker
  // than 2px), flaring a pixel at the root.
  for (let y = trunk.top; y <= TREE_BASE; y++) {
    const flare = y >= TREE_BASE - 1;
    for (let x = trunk.left; x <= trunk.right; x++) {
      put(s, [x, y], x === trunk.left ? log.barkLight : log.bark);
    }
    if (flare) {
      put(s, [trunk.left - 1, y], log.bark);
      put(s, [trunk.right + 1, y], log.barkDark);
    }
  }

  // Canopy: the frontmost blob a pixel falls in decides its shading.
  const [, low, mid, high] = leaf;
  for (let i = 0; i < (TILE - 2) * (trunk.top + 2); i++) {
    const at = vector.add(idxToPos(i, TILE - 2), [1, 0]);
    const blob = blobAt(blobs, at);
    if (blob == null) continue;
    const [centre, radius] = blob;
    const lit = -vector.sum(vector.sub(at, centre)) / (radius * 1.4);
    put(s, at, lit > 0.3 ? high : lit > -0.4 ? mid : low);
  }
  for (const at of blossoms) bloomAt(s, at);
  return outlined(s, leaf[0]);
};

// A cactus is 16x16: a trunk, usually with arms. Each look has its own
// silhouette; all of them stand on row 14 (the outline takes row 15).
const CACTUS_LOOKS: readonly CactusLook[] = [
  {
    // Two arms raised, the right one lower.
    parts: [
      // [corner, size], which merge into one shape.
      [
        [2, 4],
        [3, 7],
      ], // left arm
      [
        [3, 9],
        [4, 3],
      ], // left elbow into the trunk
      [
        [11, 6],
        [3, 6],
      ], // right arm
      [
        [9, 10],
        [3, 3],
      ], // right elbow into the trunk
      [
        [6, 1],
        [4, 14],
      ], // trunk
    ],
    bloom: [7, 1],
  },
  {
    // Tall, with a single arm on the right.
    parts: [
      [
        [11, 3],
        [3, 7],
      ], // right arm
      [
        [9, 8],
        [3, 3],
      ], // right elbow into the trunk
      [
        [6, 1],
        [4, 14],
      ], // trunk
    ],
    bloom: [7, 1],
  },
  {
    // A squat barrel with no arms.
    parts: [
      [
        [4, 5],
        [8, 10],
      ],
    ],
    bloom: [7, 5],
  },
  {
    // Two arms, the left one higher, on a shorter trunk.
    parts: [
      [
        [2, 2],
        [3, 6],
      ], // left arm
      [
        [3, 7],
        [4, 3],
      ], // left elbow into the trunk
      [
        [11, 8],
        [3, 5],
      ], // right arm
      [
        [9, 11],
        [3, 3],
      ], // right elbow into the trunk
      [
        [6, 3],
        [4, 12],
      ], // trunk
    ],
    bloom: [2, 2],
  },
];

const cactusPlant = (_rng: Rng, { parts, bloom }: CactusLook) => {
  const s = blank();
  const inside = (at: Pos) =>
    parts.some(([corner, size]) => vector.inBounds(at, size, corner));
  const [, low, mid, high] = cactus;
  for (let i = 0; i < TILE ** 2; i++) {
    const at = idxToPos(i, TILE);
    if (!inside(at)) continue;
    // Lit on the left edge and the top, shaded on the right.
    const lit =
      !inside(vector.sub(at, [1, 0])) || !inside(vector.sub(at, [0, 1]));
    put(s, at, !inside(vector.add(at, [1, 0])) ? low : lit ? high : mid);
  }
  // A single bloom on top of a trunk or an arm.
  bloomAt(s, bloom);
  return outlined(s, cactus[0]);
};

// A mushroom is 16x16: a few toadstools, each a pale stalk under a domed cap.
// Every look has one standing on row 14, like the other structures.
const MUSHROOM_LOOKS: readonly (readonly Toadstool[])[] = [
  // Each toadstool is { x: centre, base: the stalk's lowest row, stalk: its
  // height, width and height: the cap's }. Back (higher up) to front.
  // One big toadstool.
  [{ x: 8, base: 14, stalk: 4, width: 12, height: 6 }],
  // A cluster of three.
  [
    { x: 5, base: 12, stalk: 4, width: 7, height: 4 },
    { x: 11, base: 12, stalk: 3, width: 6, height: 4 },
    { x: 8, base: 14, stalk: 3, width: 8, height: 5 },
  ],
  // A tall slender one and a small one beside it.
  [
    { x: 6, base: 13, stalk: 7, width: 8, height: 5 },
    { x: 11, base: 14, stalk: 2, width: 5, height: 3 },
  ],
  // A patch of four small ones.
  [
    { x: 10, base: 12, stalk: 3, width: 5, height: 3 },
    { x: 4, base: 13, stalk: 2, width: 5, height: 3 },
    { x: 7, base: 14, stalk: 3, width: 6, height: 4 },
    { x: 13, base: 14, stalk: 1, width: 4, height: 3 },
  ],
];

const toadstool = (
  s: Pixels,
  rng: Rng,
  { x: cx, base, stalk, width, height }: Toadstool
) => {
  // Stalk: lit on the left, shaded on the right.
  const stalkWidth = width >= 9 ? 3 : 2;
  const stalkLeft = cx - Math.floor(stalkWidth / 2);
  for (let y = base - stalk + 1; y <= base; y++) {
    for (let dx = 0; dx < stalkWidth; dx++) {
      put(
        s,
        [stalkLeft + dx, y],
        dx === 0
          ? mushroom.stalk[2]
          : dx === stalkWidth - 1
            ? mushroom.stalk[0]
            : mushroom.stalk[1]
      );
    }
  }

  // Cap: a dome whose flat underside sits just above the stalk, rows
  // narrowing towards the top, with a wobble so the edge is not smooth.
  const bottom = base - stalk;
  const middle = bottom - (height - 1) / 2;
  for (let y = bottom - height + 1; y <= bottom; y++) {
    const rise = (bottom - y) / height;
    const half = (width / 2) * Math.sqrt(1 - rise * rise) + (rng() - 0.5) * 0.8;
    for (let x = Math.ceil(cx - half); x < Math.floor(cx + half); x++) {
      const lit =
        (-(x + 0.5 - cx) / (width / 2) - (y - middle) / (height / 2)) * 0.5;
      const spot = y < bottom && width >= 6 && lit > -0.2 && rng() < 0.12;
      put(
        s,
        [x, y],
        y === bottom
          ? mushroom.cap[0]
          : spot
            ? mushroom.stalk[2]
            : shade(mushroom.cap, lit)
      );
    }
  }
};

const mushroomPlant = (rng: Rng, toadstools: readonly Toadstool[]) => {
  const s = blank();
  for (const details of toadstools) toadstool(s, rng, details);
  return outlined(s);
};

// A fern is 16x16: fronds fanning out from one root on row 14. Each look is
// drawn by hand (a, b, c = darker to lighter), centred on the tile.
const FERN_LOOKS = [
  // A broad, even fan.
  [
    "......c.......",
    "..c...cb...c..",
    "..bc..cb..cb..",
    "...bc.cb.cb...",
    "c...bccbcb...c",
    ".bc..cccb..cb.",
    "..bbc.cb.cbb..",
    "....bccbcb....",
    "......ab......",
    ".....aaaa.....",
  ],
  // Tall and upright.
  [
    "......c.......",
    "......cb......",
    "...c..cb..c...",
    "...cb.cb.cb...",
    "....cbcbcb....",
    ".c..cbcbb..c..",
    ".bc..ccbb.cb..",
    "..bc.ccb.cb...",
    "...bbccbbb....",
    "....bcbcb.....",
    "......ab......",
    ".....aaaa.....",
  ],
  // Low and wide, drooping at the tips.
  [
    "...cc....cc...",
    ".cc.bc..cb.cc.",
    "cb...bccb...bc",
    "b..ccbccbcc..b",
    "..cb..cb..bc..",
    "..b..cccb..b..",
    ".....abab.....",
    ".....aaaa.....",
  ],
  // Leaning to the left, with a young frond on the right.
  [
    "..c...........",
    "..cb..c.......",
    "c..cb.cb......",
    "bc..cbcb...c..",
    ".bc..cccb.cb..",
    "..bbc.ccbcb...",
    "....bccccb....",
    ".....bccb.....",
    "......abb.....",
    ".....aaaa.....",
  ],
];

// Draws a look given as rows, resting on row 14 and outlined in `edge`.
const drawn =
  (edge: string, legend: Legend) => (_rng: Rng, rows: readonly string[]) => {
    const s = blank();
    stamp(s, rows, legend, [1, TILE - 1 - rows.length]);
    return outlined(s, edge);
  };

const fernPlant = () => {
  const [edge, a, b, c] = fern;
  return drawn(edge, { a, b, c });
};

// Obsidian is jagged shards of dark glass.
const OBSIDIAN_LOOKS = [
  [
    "......hl......",
    "......hm......",
    "...h..hmd.....",
    "..hl..hmd.h...",
    "..hmlhlmddl...",
    "..hmhmmmddmd..",
    "...mlmdddmd...",
    "..ddmmdddddd..",
  ],
  [
    ".h..........h.",
    ".hl...h....hd.",
    "..hm..hl..hm..",
    "..hmd.hm..md..",
    "...md.hmdhm...",
    "...hmdhmdmd...",
    "....mmmmmd....",
    "...ddddddddd..",
  ],
];
const obsidianShards = () => {
  const [edge, d, m, l, h] = PALETTE.obsidian;
  return drawn(edge, { d, m, l, h });
};

// Sulfur grows as a cluster of points, or a bunch of needles.
const SULFUR_LOOKS = [
  [
    "......hl......",
    "......hm......",
    "..hl..lm..hl..",
    "..hmd.hlm.hm..",
    "...mdhlm..md..",
    "..dmmmdddmmdd.",
  ],
  [
    ".....h........",
    ".h...h....h...",
    ".hd..hd..hd...",
    "..hd.hd.hd..h.",
    "..hd.hd.hd.hd.",
    "...hdhdhd.hd..",
    "...mmmmmmmmm..",
    "..ddddddddddd.",
  ],
];
const sulfurCrystals = () => {
  const [edge, d, m, l, h] = PALETTE.sulfur;
  return drawn(edge, { d, m, l, h });
};

// A horned skull, or a ribcage.
const BONE_LOOKS = [
  [
    "h............h",
    "hl..........hl",
    ".hl..hhhh..hl.",
    "..hlhhhhhlhl..",
    "...hhhhhhll...",
    "...heehheel...",
    "....hhhhhl....",
    ".....hhll.....",
    ".....hele.....",
  ],
  [
    "..hhhh..hhhh..",
    ".hl..hllh..hl.",
    ".h....hl....l.",
    "..hhh.hl.hhl..",
    ".hl..hhlhh.hl.",
    ".h....hl....l.",
    "..hh..hl..hl..",
    "......hl......",
    "...llllllll...",
  ],
];
const bonePile = () => {
  const [edge, e, l, h] = PALETTE.bone;
  return drawn(edge, { e, l, h });
};

// A tuft of dry grass.
const SCRUB_LOOKS = [
  [
    "..g......g....",
    "..g..g...g..g.",
    "g..g.g..g..g..",
    "g..g.gg.g.g...",
    ".g.dg.g.gdg...",
    "..dddgdgddd...",
    "...ddddddd....",
  ],
];
const scrubTuft = () => {
  const [edge, d, g] = PALETTE.scrub;
  return drawn(edge, { d, g });
};

// A spruce is 16x32: tiers of boughs, each wider than the last, on a short
// trunk. Each tier is its own outlined chunk, so the tiers read apart.
interface Tier {
  // Its first row, how many rows it has, and its widest half-width.
  top: number;
  height: number;
  reach: number;
}

interface SpruceLook {
  // From the top tier down.
  tiers: readonly Tier[];
  // How many rows of each tier carry snow, and how far across it lies.
  snowRows: number;
  snowReach: number;
}

const SPRUCE_LOOKS: readonly SpruceLook[] = [
  {
    // Five small tiers, snow only on the tips.
    tiers: [
      { top: 1, height: 6, reach: 2 },
      { top: 5, height: 7, reach: 3 },
      { top: 10, height: 7, reach: 3 },
      { top: 15, height: 7, reach: 4 },
      { top: 20, height: 8, reach: 4 },
    ],
    snowRows: 2,
    snowReach: 0.35,
  },
  {
    // Four tiers, shorter, with more snow.
    tiers: [
      { top: 3, height: 6, reach: 2 },
      { top: 7, height: 7, reach: 3 },
      { top: 12, height: 7, reach: 4 },
      { top: 18, height: 9, reach: 5 },
    ],
    snowRows: 3,
    snowReach: 0.5,
  },
  {
    // Broad, with wide boughs.
    tiers: [
      { top: 4, height: 7, reach: 3 },
      { top: 9, height: 8, reach: 5 },
      { top: 15, height: 9, reach: 6 },
      { top: 21, height: 8, reach: 7 },
    ],
    snowRows: 2,
    snowReach: 0.5,
  },
  {
    // Heavy with snow.
    tiers: [
      { top: 2, height: 7, reach: 3 },
      { top: 7, height: 8, reach: 4 },
      { top: 13, height: 8, reach: 4 },
      { top: 19, height: 9, reach: 5 },
    ],
    snowRows: 5,
    snowReach: 0.8,
  },
];
// A short trunk, lit on the left, with its lowest row on the sprite's last.
const SPRUCE_TRUNK = ["hB", "hB", "hB", "hB", "hB"];
const SPRUCE_TRUNK_TOP = 26;

// The rows of one tier: lit on the left, shaded on the right, narrower on
// alternate rows lower down, with snow on its top rows and left tips.
const tierRows = (
  { height, reach }: Tier,
  { snowRows, snowReach }: SpruceLook
) =>
  typedRange(height).map(row => {
    const widest = Math.round(1 + ((row + 0.5) * (reach - 1)) / height);
    const half =
      row >= height * 0.4 && row % 2 === 1 ? Math.max(1, widest - 1) : widest;
    const columns = typedRange(2 * half).map(i => {
      const across = (i + 0.5 - half) / half;
      if (row < snowRows && across < snowReach) return row === 0 ? "t" : "s";
      if (row >= 3 && row % 3 === 0 && i === 0) return "s";
      return across < -0.45 ? "l" : across > 0.35 ? "d" : "m";
    });
    const gap = ".".repeat(reach - half);
    return gap + columns.join("") + gap;
  });

const sprucePlant = (_rng: Rng, look: SpruceLook) => {
  const s = blank(2);
  const legend = {
    l: spruce[3],
    m: spruce[2],
    d: spruce[1],
    t: snowCap[0],
    s: snowCap[1],
    h: log.barkLight,
    B: log.bark,
  };
  stamp(s, SPRUCE_TRUNK, legend, [7, SPRUCE_TRUNK_TOP], { outline: spruce[0] });
  // The lowest tier first, so the ones above it overlap it.
  for (const tier of look.tiers.toReversed()) {
    stamp(s, tierRows(tier, look), legend, [8 - tier.reach, tier.top], {
      outline: spruce[0],
    });
  }
  return s;
};

// An ice crystal is 16x16: a cluster of pointed prisms, the tallest last.
// Each is [left, width, top, base].
type Prism = readonly [left: number, width: number, top: number, base: number];
const CRYSTAL_LOOKS: readonly (readonly Prism[])[] = [
  [
    [2, 3, 6, 13],
    [11, 3, 7, 13],
    [6, 4, 2, 13],
  ],
  [
    [1, 3, 9, 13],
    [12, 3, 8, 13],
    [8, 4, 5, 13],
    [4, 3, 1, 13],
  ],
];

// The rows of one prism: a three-row point, a lit left face, a shaded right
// face and a dark base.
const prismRows = (width: number, top: number, base: number) =>
  typedRange(base - top + 1).map(row => {
    const point = Math.min(Math.max(0, 3 - row), Math.floor((width - 1) / 2));
    return typedRange(width)
      .map(x => {
        if (x < point || x > width - 1 - point) return ".";
        if (row === base - top) return "d";
        if (x === 0 && row >= 2 && row < base - top - 1) return "h";
        const across = x / width;
        return across < 0.34 ? "l" : across < 0.67 ? "m" : "d";
      })
      .join("");
  });

const crystalPlant = (_rng: Rng, prisms: readonly Prism[]) => {
  const s = blank();
  const legend = {
    l: crystal[3],
    m: crystal[2],
    d: crystal[1],
    h: crystal[4],
  };
  for (const [left, width, top, base] of prisms) {
    stamp(s, prismRows(width, top, base), legend, [left, top], {
      outline: crystal[0],
    });
  }
  return s;
};

export const structures = [
  variants("tree", TREE_LOOKS, tree),
  variants("spruce", SPRUCE_LOOKS, sprucePlant, {
    colour: PALETTE.flat.spruce,
  }),
  variants("ice_crystal", CRYSTAL_LOOKS, crystalPlant, {
    colour: PALETTE.flat.iceCrystal,
  }),
  variants("cactus", CACTUS_LOOKS, cactusPlant),
  variants("mushroom", MUSHROOM_LOOKS, mushroomPlant, {
    colour: PALETTE.flat.mushroom,
  }),
  variants("fern", FERN_LOOKS, fernPlant(), { colour: PALETTE.flat.fern }),
  variants("obsidian", OBSIDIAN_LOOKS, obsidianShards(), {
    colour: PALETTE.flat.obsidian,
  }),
  variants("sulfur_crystal", SULFUR_LOOKS, sulfurCrystals(), {
    colour: PALETTE.flat.sulfurCrystal,
  }),
  variants("bones", BONE_LOOKS, bonePile(), { colour: PALETTE.flat.bones }),
  variants("dry_scrub", SCRUB_LOOKS, scrubTuft(), {
    colour: PALETTE.flat.dryScrub,
  }),
];
