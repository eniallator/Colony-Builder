// Moving entities: 4 facing directions x 2 walk frames. To add one, write a
// `draw(dir, frame)` and add a `directional(...)` line. Sprite names must be
// `<entityType>_<dir>`. Frame 1 bobs up 1px; shadows are drawn separately.

import type { Facing } from "../../../shared/src/facing.ts";
import {
  blank,
  NEIGHBOURS,
  put,
  rect,
  roundBox,
  TILE,
  type Dot,
  type Pixels,
  type Point,
} from "../core.ts";
import { PALETTE } from "../palette.ts";
import { blit } from "../png.ts";
import { stamp } from "./compose.ts";
import { directional, DIRS, type Sprite, type SpriteMeta } from "./define.ts";

/** Draws an entity facing `dir`. */
type Draw = (dir: Facing, frame: number) => Pixels;

/** One frame of a tool swing (see `SWINGS`). */
interface Swing {
  lift: number;
  handle: Point;
  len: number;
}

// The panel on a robot's back, where it is programmed: a metal plate (s) with a
// screen (v) of code (c) beside two buttons (r, k).
const PROGRAMMING_PANEL = ["vvvvvs", "vccvvr", "vvvvvs", "vcccvk"];

const robot: Draw = (dir, frame) => {
  const { dark, base, light, visor, code, glow, led } = PALETTE.robot;
  const [, metal, , key] = PALETTE.stone;
  const s = blank();
  const dy = frame === 1 ? -1 : 0;
  // Treads peek out below the body, which bobs up on the second frame.
  for (const x of [4, 5, 10, 11]) put(s, x, 13, PALETTE.outline);
  for (const x of [4, 11]) put(s, x, 12, PALETTE.outline);
  roundBox(s, 3, 3 + dy, 10, 10, {
    fillC: base,
    hi: light,
    lo: dark,
    outline: PALETTE.outline,
  });
  if (dir === "down") {
    rect(s, 5, 8 + dy, 6, 2, visor);
    put(s, 6, 9 + dy, glow);
    put(s, 9, 9 + dy, glow);
  } else if (dir === "up") {
    // The panel sits inside the body's lit and shaded edges.
    const legend = { s: metal, v: visor, c: code, r: led, k: key };
    stamp(s, PROGRAMMING_PANEL, legend, [5, 5 + dy]);
  } else if (dir === "left") {
    rect(s, 4, 8 + dy, 2, 2, visor);
    put(s, 4, 9 + dy, glow);
    // Side-on, the panel stands a pixel out from the rear side.
    rect(s, 12, 5 + dy, 1, 4, metal);
    rect(s, 13, 5 + dy, 1, 4, PALETTE.outline);
  } else {
    rect(s, 10, 8 + dy, 2, 2, visor);
    put(s, 11, 9 + dy, glow);
    rect(s, 2, 5 + dy, 1, 4, PALETTE.outline);
    rect(s, 3, 5 + dy, 1, 4, metal);
  }
  return s;
};

const player: Draw = (dir, frame) => {
  const p = PALETTE.player;
  const s = blank();
  const dy = frame === 1 ? -1 : 0;
  // Feet alternate between frames.
  for (const x of frame === 0 ? [5, 10] : [6, 9]) put(s, x, 14, p.feet);
  roundBox(s, 4, 9 + dy, 8, 5, {
    fillC: p.tunic,
    hi: p.tunicLight,
    lo: p.tunicDark,
    outline: PALETTE.outline,
  });
  roundBox(s, 4, 2 + dy, 8, 8, {
    fillC: p.skin,
    hi: p.skin,
    lo: p.skin,
    outline: PALETTE.outline,
  });
  if (dir === "down") {
    rect(s, 5, 3 + dy, 6, 2, p.hair);
    put(s, 6, 6 + dy, PALETTE.outline);
    put(s, 9, 6 + dy, PALETTE.outline);
  } else if (dir === "up") {
    rect(s, 5, 3 + dy, 6, 6, p.hair);
  } else if (dir === "left") {
    rect(s, 5, 3 + dy, 6, 2, p.hair);
    rect(s, 8, 5 + dy, 3, 3, p.hair);
    put(s, 5, 6 + dy, PALETTE.outline);
  } else {
    rect(s, 5, 3 + dy, 6, 2, p.hair);
    rect(s, 5, 5 + dy, 3, 3, p.hair);
    put(s, 10, 6 + dy, PALETTE.outline);
  }
  return s;
};

// Walk cycle: time each of the two frames is shown while moving.
const WALK = { frameSec: 0.16 };

// Gathering: a tool swung down from a raised position, 4 frames. The body sits
// up 1px (`lift`) while the tool is raised. `handle` is the direction the
// handle points from the grip (as if facing right) and `len` how many pixels
// long it looks.
//  - Side-on: the handle turns a step round the grip, from raised to striking.
//  - Facing the viewer: the tool swings toward them, so it shortens while it
//    comes down past the grip, then reaches out below it.
//  - Facing away: the tool swings away, so it dips behind the body's top edge.
const SWINGS: Record<"side" | "toward" | "away", readonly Swing[]> = {
  side: [
    { lift: 1, handle: [0, -1], len: 2 },
    { lift: 1, handle: [1, -1], len: 2 },
    { lift: 0, handle: [1, 0], len: 2 },
    { lift: 0, handle: [1, 1], len: 2 },
  ],
  toward: [
    { lift: 1, handle: [0, -1], len: 2 },
    { lift: 1, handle: [0, -1], len: 1 },
    { lift: 0, handle: [0, 1], len: 1 },
    { lift: 0, handle: [0, 1], len: 2 },
  ],
  away: [
    { lift: 1, handle: [0, -1], len: 2 },
    { lift: 1, handle: [0, -1], len: 2 },
    { lift: 0, handle: [0, -1], len: 1 },
    { lift: 0, handle: [0, -1], len: 1 },
  ],
};
const SWING_OF: Record<Facing, keyof typeof SWINGS> = {
  left: "side",
  right: "side",
  down: "toward",
  up: "away",
};
const GATHER = { frameSec: 0.15 };

/**
 * The pixels of a tool held at `grip`, as [x, y, colour] with the grip hand
 * first, then the handle and a head across its tip.
 */
const toolPixels = (
  [gx, gy]: Point,
  [hx, hy]: Point,
  len: number,
  hand: string
): Dot[] => {
  const { ore, log } = PALETTE;
  const tip: Point = [gx + len * hx, gy + len * hy];
  // Across the handle's tip, so the head turns with the handle.
  const [px, py] = [-hy, hx];
  const handle = Array.from({ length: len - 1 }, (_, i): Dot => [
    gx + (i + 1) * hx,
    gy + (i + 1) * hy,
    log.bark,
  ]);
  return [
    [gx, gy, hand],
    ...handle,
    [...tip, log.barkLight],
    [tip[0] + px, tip[1] + py, ore[1]],
    [tip[0] - px, tip[1] - py, ore[2]],
  ];
};

/** Puts `pixels` on `s` with a 1px outline around them, like the rest of the art. */
const drawOutlined = (s: Pixels, pixels: readonly Dot[]) => {
  const covered = new Set(pixels.map(([x, y]) => y * TILE + x));
  const isEmpty = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < TILE &&
    y < TILE &&
    s[(y * TILE + x) * 4 + 3] === 0 &&
    !covered.has(y * TILE + x);
  for (const [x, y] of pixels) {
    for (const [dx, dy] of NEIGHBOURS) {
      if (isEmpty(x + dx, y + dy)) put(s, x + dx, y + dy, PALETTE.outline);
    }
  }
  for (const [x, y, colour] of pixels) put(s, x, y, colour);
};

/**
 * `body` with the `behind` pixels beyond it, which hides them where they
 * overlap, and the `front` pixels over it, each outlined.
 */
const layered = (
  body: Pixels,
  behind: readonly Dot[],
  front: readonly Dot[]
): Pixels => {
  const s = blank();
  drawOutlined(s, behind);
  blit(s, TILE, body, 0, 0);
  drawOutlined(s, front);
  return s;
};

/**
 * Wraps a body drawing into a gather frame: the body with a tool swung out
 * from `grip` (a point just outside the right edge of the body, at about arm
 * height). The tool is in the hand on the right as seen when facing right or
 * towards the viewer, and mirrored to the left for the other two facings. Only
 * facing the viewer is it in front of the body; otherwise the body hides what
 * it overlaps.
 */
const gathering =
  (draw: Draw, grip: Point, hand: string) =>
  (dir: Facing, { lift, handle, len }: Swing): Pixels => {
    const body = draw(dir, lift);
    const mirrored = dir === "left" || dir === "up";
    const pixels = toolPixels(
      [mirrored ? TILE - 1 - grip[0] : grip[0], grip[1] - lift],
      [mirrored ? -handle[0] : handle[0], handle[1]],
      len,
      hand
    );
    return dir === "down"
      ? layered(body, [], pixels)
      : layered(body, pixels, []);
  };

const gatherSprites = (
  name: string,
  draw: Draw,
  grip: Point,
  hand: string,
  meta: SpriteMeta
): Sprite[] =>
  DIRS.map(dir => ({
    name: `${name}_gather_${dir}`,
    frames: SWINGS[SWING_OF[dir]].map(swing =>
      gathering(draw, grip, hand)(dir, swing)
    ),
    ...GATHER,
    ...meta,
  }));

// Processing: both hands working at something in front, striking in turn, 4
// frames. The body dips (`lift` 0) as a hand lands and rises (1) between.
// Hands are placed relative to where the left one lands facing the viewer, or
// the near one lands side-on, as if facing right. The hands stay clear of the
// face.
interface Beat {
  lift: number;
  /** Hands in front of the body. */
  near: readonly Point[];
  /** Hands beyond the body, which hides them where they overlap. */
  far: readonly Point[];
}

const BEATS: Record<"side" | "toward" | "away", readonly Beat[]> = {
  side: [
    { lift: 0, near: [[-1, 0]], far: [[-1, -3]] },
    { lift: 1, near: [[-1, -2]], far: [[-1, -1]] },
    { lift: 0, near: [[-1, -3]], far: [[-1, 0]] },
    { lift: 1, near: [[-1, -1]], far: [[-1, -2]] },
  ],
  toward: [
    {
      lift: 0,
      near: [
        [0, 0],
        [9, -2],
      ],
      far: [],
    },
    {
      lift: 1,
      near: [
        [0, -1],
        [9, -1],
      ],
      far: [],
    },
    {
      lift: 0,
      near: [
        [0, -2],
        [9, 0],
      ],
      far: [],
    },
    {
      lift: 1,
      near: [
        [0, -1],
        [9, -1],
      ],
      far: [],
    },
  ],
  // Facing away, the work is hidden: both hands pump from behind the sides.
  away: [
    {
      lift: 0,
      near: [],
      far: [
        [0, -1],
        [10, -4],
      ],
    },
    {
      lift: 1,
      near: [],
      far: [
        [0, -3],
        [10, -2],
      ],
    },
    {
      lift: 0,
      near: [],
      far: [
        [0, -4],
        [10, -1],
      ],
    },
    {
      lift: 1,
      near: [],
      far: [
        [0, -2],
        [10, -3],
      ],
    },
  ],
};
const PROCESS = { frameSec: 0.12 };

/** A 2x2 hand with its top left corner at `x`, `y`. */
const handPixels = ([x, y]: Point, colour: string): Dot[] => [
  [x, y, colour],
  [x + 1, y, colour],
  [x, y + 1, colour],
  [x + 1, y + 1, colour],
];

/**
 * An entity's processing frames in every facing. `anchors` says where the
 * beat's hands are measured from: side-on (facing right), and otherwise.
 * Facing away, each hand comes in by `tuck`, for a body too narrow to hide part
 * of it where the beat has it.
 */
const processSprites = (
  name: string,
  draw: Draw,
  anchors: { side: Point; front: Point; tuck: number },
  hand: string,
  meta: SpriteMeta
): Sprite[] =>
  DIRS.map(dir => ({
    name: `${name}_process_${dir}`,
    frames: BEATS[SWING_OF[dir]].map(({ lift, near, far }) => {
      const [ax, ay] = SWING_OF[dir] === "side" ? anchors.side : anchors.front;
      // Facing left mirrors facing right; a hand is 2px wide.
      const place = ([dx, dy]: Point): Point => [
        dir === "left" ? TILE - 2 - (ax + dx) : ax + dx,
        ay + dy,
      ];
      const handsAt = (at: readonly Point[]) =>
        at.flatMap(point => handPixels(place(point), hand));
      // The left hand comes in rightwards, and the right one leftwards.
      const tucked =
        dir === "up"
          ? far.map(([dx, dy]): Point => [
              dx + (dx > 0 ? -anchors.tuck : anchors.tuck),
              dy,
            ])
          : far;
      return layered(draw(dir, lift), handsAt(tucked), handsAt(near));
    }),
    ...PROCESS,
    ...meta,
  }));

// Every sprite of an entity shares one zoomed-out colour.
const ROBOT = { colour: PALETTE.flat.robot };
const PLAYER = { colour: PALETTE.flat.player };

export const entities = [
  ...directional("robot", 2, robot, { ...WALK, ...ROBOT }),
  ...directional("player", 2, player, { ...WALK, ...PLAYER }),
  ...gatherSprites("robot", robot, [13, 9], PALETTE.robot.light, ROBOT),
  ...gatherSprites("player", player, [12, 11], PALETTE.player.skin, PLAYER),
  ...processSprites(
    "robot",
    robot,
    { side: [13, 11], front: [2, 11], tuck: 0 },
    PALETTE.robot.light,
    ROBOT
  ),
  ...processSprites(
    "player",
    player,
    { side: [12, 12], front: [2, 12], tuck: 1 },
    PALETTE.player.skin,
    PLAYER
  ),
];
