// Moving entities: 4 facing directions x 2 walk frames. To add one, write a
// `draw(dir, frame)` and add a `directional(...)` line. Sprite names must be
// `<entityType>_<dir>`. Frame 1 bobs up 1px; shadows are drawn separately.

import { tuple } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { layerName } from "../../../client/src/art/composed.ts";
import { unsafeColourName } from "../../../shared/src/atlas/look.ts";
import type { Facing } from "../../../shared/src/geometry/facing.ts";
import { posToIdx, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  blank,
  mirrorX,
  NEIGHBOURS,
  pixelAt,
  put,
  rect,
  roundBox,
  TILE,
  type Dot,
  type Pixels,
} from "../core.ts";
import { PALETTE } from "../palette.ts";
import { blit } from "../png.ts";
import { characterPieces, type Layers } from "./character.ts";
import { stamp } from "./compose.ts";
import { PLAYER } from "./composed.ts";
import { directional, DIRS, type Sprite, type SpriteMeta } from "./define.ts";

// Draws an entity facing `dir`.
type Draw = (dir: Facing, frame: number) => Pixels;

// One frame of a tool swing (see `SWINGS`).
interface Swing {
  lift: number;
  handle: Pos;
  len: number;
}

// The pixels of a 2x2 square, from its top left corner.
const QUAD: readonly Pos[] = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
];

// The panel on a robot's back, where it is programmed: a metal plate (s) with a
// screen (v) of code (c) beside two buttons (r, k).
const PROGRAMMING_PANEL = ["vvvvvs", "vccvvr", "vvvvvs", "vcccvk"];

const robot: Draw = (dir, frame) => {
  const { dark, base, light, visor, code, glow, led } = PALETTE.robot;
  const [, metal, , key] = PALETTE.stone;
  const s = blank();
  const dy = frame === 1 ? -1 : 0;
  // Treads peek out below the body, which bobs up on the second frame.
  for (const x of [4, 5, 10, 11]) put(s, [x, 13], PALETTE.outline);
  for (const x of [4, 11]) put(s, [x, 12], PALETTE.outline);
  roundBox(s, [3, 3 + dy], [10, 10], {
    fillC: base,
    hi: light,
    lo: dark,
    outline: PALETTE.outline,
  });
  if (dir === "down") {
    rect(s, [5, 8 + dy], [6, 2], visor);
    put(s, [6, 9 + dy], glow);
    put(s, [9, 9 + dy], glow);
  } else if (dir === "up") {
    // The panel sits inside the body's lit and shaded edges.
    const legend = { s: metal, v: visor, c: code, r: led, k: key };
    stamp(s, PROGRAMMING_PANEL, legend, [5, 5 + dy]);
  } else if (dir === "left") {
    rect(s, [4, 8 + dy], [2, 2], visor);
    put(s, [4, 9 + dy], glow);
    // Side-on, the panel stands a pixel out from the rear side.
    rect(s, [12, 5 + dy], [1, 4], metal);
    rect(s, [13, 5 + dy], [1, 4], PALETTE.outline);
  } else {
    rect(s, [10, 8 + dy], [2, 2], visor);
    put(s, [11, 9 + dy], glow);
    rect(s, [2, 5 + dy], [1, 4], PALETTE.outline);
    rect(s, [3, 5 + dy], [1, 4], metal);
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
 * The pixels of a tool held at `grip`, with the grip hand first, then the
 * handle and a head across its tip.
 */
const toolPixels = (
  grip: Pos,
  handle: Pos,
  len: number,
  hand: string
): Dot[] => {
  const { ore, log } = PALETTE;
  const tip = vector.add(grip, vector.multiply(handle, len));
  // Across the handle's tip, so the head turns with the handle.
  const across: Pos = [-handle[1], handle[0]];
  const stem = Array.from({ length: len - 1 }, (_, i): Dot => [
    pipe(handle, vector.multiply(i + 1), vector.add(grip)),
    log.bark,
  ]);
  return [
    [grip, hand],
    ...stem,
    [tip, log.barkLight],
    [vector.add(tip, across), ore[1]],
    [vector.sub(tip, across), ore[2]],
  ];
};

// Puts `pixels` on `s` with a 1px outline around them, like the rest of the art.
const drawOutlined = (s: Pixels, pixels: readonly Dot[]) => {
  const covered = new Set(pixels.map(([at]) => posToIdx(at, TILE)));
  const isEmpty = (at: Pos) =>
    vector.inBounds(at, [TILE, TILE], 0) &&
    s[pixelAt(at) + 3] === 0 &&
    !covered.has(posToIdx(at, TILE));
  for (const [at] of pixels) {
    for (const step of NEIGHBOURS) {
      const next = vector.add(at, step);
      if (isEmpty(next)) put(s, next, PALETTE.outline);
    }
  }
  for (const [at, colour] of pixels) put(s, at, colour);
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
  blit(s, TILE, body, [0, 0]);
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
const swung = (
  dir: Facing,
  grip: Pos,
  { lift, handle, len }: Swing,
  hand: string
): { behind: Dot[]; front: Dot[] } => {
  const mirrored = dir === "left" || dir === "up";
  const pixels = toolPixels(
    vector.sub(mirrored ? mirrorX(grip) : grip, [0, lift]),
    mirrored ? vector.multiply(handle, [-1, 1]) : handle,
    len,
    hand
  );
  return dir === "down"
    ? { behind: [], front: pixels }
    : { behind: pixels, front: [] };
};

const gathering =
  (draw: Draw, grip: Pos, hand: string) =>
  (dir: Facing, swing: Swing): Pixels => {
    const { behind, front } = swung(dir, grip, swing, hand);
    return layered(draw(dir, swing.lift), behind, front);
  };

const gatherSprites = (
  name: string,
  draw: Draw,
  grip: Pos,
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

// Processing: both hands working together on something in front, drawing
// together and apart, 4 frames. The body dips (`lift` 0) as the hands meet and
// rises (1) as they part. Hands are placed relative to where the left one rests
// facing the viewer, or the near one rests side-on, as if facing right. The
// hands stay clear of the face.
interface Beat {
  lift: number;
  // Hands in front of the body.
  near: readonly Pos[];
  // Hands beyond the body, which hides them where they overlap.
  far: readonly Pos[];
}

const BEATS: Record<"side" | "toward" | "away", readonly Beat[]> = {
  // Side-on, the hands slide together vertically.
  side: [
    { lift: 1, near: [[0, 0]], far: [[0, -5]] },
    { lift: 1, near: [[0, -1]], far: [[0, -4]] },
    { lift: 0, near: [[0, -2]], far: [[0, -3]] },
    { lift: 1, near: [[0, -1]], far: [[0, -4]] },
  ],
  // Facing the viewer, the hands draw together over the middle and part again.
  toward: [
    {
      lift: 1,
      near: [
        [0, -2],
        [9, -2],
      ],
      far: [],
    },
    {
      lift: 1,
      near: [
        [2, -2],
        [7, -2],
      ],
      far: [],
    },
    {
      lift: 0,
      near: [
        [3, -3],
        [5, -3],
      ],
      far: [],
    },
    {
      lift: 1,
      near: [
        [2, -2],
        [7, -2],
      ],
      far: [],
    },
  ],
  // Facing away, the work is hidden: both hands move in and out from behind the
  // sides.
  away: [
    {
      lift: 1,
      near: [],
      far: [
        [0, -2],
        [10, -2],
      ],
    },
    {
      lift: 1,
      near: [],
      far: [
        [1, -2],
        [9, -2],
      ],
    },
    {
      lift: 0,
      near: [],
      far: [
        [2, -3],
        [8, -3],
      ],
    },
    {
      lift: 1,
      near: [],
      far: [
        [1, -2],
        [9, -2],
      ],
    },
  ],
};
const PROCESS = { frameSec: 0.12 };

/**
 * An entity's processing frames in every facing. `anchors` says where the
 * beat's hands are measured from: side-on (facing right), and otherwise.
 */
const handled = (
  dir: Facing,
  anchors: { side: Pos; front: Pos },
  { near, far }: Beat,
  hand: string
): { behind: Dot[]; front: Dot[] } => {
  const anchor = SWING_OF[dir] === "side" ? anchors.side : anchors.front;
  // Facing left mirrors facing right; a hand is 2px wide.
  const place = (delta: Pos): Pos => {
    const at = vector.add(anchor, delta);
    return dir === "left" ? mirrorX(at, 2) : at;
  };
  // Each hand is 2x2, with its top left corner at the point.
  const handsAt = (at: readonly Pos[]) =>
    at.flatMap(point =>
      QUAD.map((offset): Dot => [vector.add(place(point), offset), hand])
    );
  return { behind: handsAt(far), front: handsAt(near) };
};

// Where each frame's sparks fall: below the body, and ahead of it side-on.
const ENERGY_BEATS: readonly { down: readonly Pos[]; side: Pos }[] = [
  {
    down: [
      [6, 13],
      [9, 12],
      [7, 14],
    ],
    side: [14, 11],
  },
  {
    down: [
      [7, 12],
      [8, 13],
      [6, 15],
    ],
    side: [15, 12],
  },
  {
    down: [
      [6, 12],
      [9, 14],
      [8, 15],
    ],
    side: [14, 12],
  },
  {
    down: [
      [8, 12],
      [7, 13],
      [9, 15],
    ],
    side: [15, 11],
  },
];

interface Burst {
  // Studs beyond the body, which hides them where they overlap.
  behind: readonly Pos[];
  // Studs in front of the body.
  front: readonly Pos[];
  // The light between and around the studs, drawn over everything.
  light: readonly Dot[];
}

/**
 * A robot's processing frames in every facing: a stud on each side of its body
 * feeds a flicker of light, `bright` and `soft` swapping every frame.
 */
const energySprites = (
  name: string,
  draw: Draw,
  meta: SpriteMeta
): Sprite[] => {
  const [, metal] = PALETTE.stone;
  const { glow, glowHot } = PALETTE.robot;

  return DIRS.map(dir => ({
    name: `${name}_process_${dir}`,
    frames: ENERGY_BEATS.map(({ down, side }, beat) => {
      const lit = beat % 2;
      const [bright, soft] = lit === 1 ? [glowHot, glow] : [glow, glowHot];
      // Facing left mirrors facing right.
      const flip = ([at, colour]: Dot): Dot => [
        dir === "left" ? mirrorX(at) : at,
        colour,
      ];
      // A 2x2 stud, one pixel of which glows.
      const stud = (at: Pos): Dot[] =>
        QUAD.map((offset): Dot => [
          vector.add(at, offset),
          vector.equals(offset, [lit, lit]) ? bright : metal,
        ]);

      const sideBurst: Burst = {
        behind: [[12, 9]],
        front: [[12, 12]],
        light: [
          [[14, 11], bright],
          [[15, 11], bright],
          [side, soft],
          [[15 - lit, 13 + lit], soft],
        ],
      };
      const bursts: Record<Facing, Burst> = {
        down: {
          behind: [],
          front: [
            [3, 12],
            [11, 12],
          ],
          light: [
            ...[6, 7, 8, 9].map((x): Dot => [[x, 12], bright]),
            ...down.map((at): Dot => [at, soft]),
          ],
        },
        up: {
          behind: [
            [2, 11],
            [12, 11],
          ],
          front: [],
          light: [
            [[2 + lit, 9], bright],
            [[13 - lit, 9], soft],
            [[1 + Math.floor(beat / 2), 10], soft],
            [[14 - Math.floor(beat / 2), 10], bright],
          ],
        },
        left: sideBurst,
        right: sideBurst,
      };
      const { behind, front, light } = bursts[dir];

      const sprite = layered(
        draw(dir, 0),
        behind.flatMap(stud).map(flip),
        front.flatMap(stud).map(flip)
      );
      for (const [at, colour] of light.map(flip)) put(sprite, at, colour);
      return sprite;
    }),
    ...PROCESS,
    ...meta,
  }));
};

// Where a player's hands work from.
const PLAYER_GRIP: Pos = [12, 11];
const PLAYER_HANDS: { side: Pos; front: Pos } = {
  side: [12, 12],
  front: [2, 12],
};

// The layers of an overlay: its hands, and whatever keeps its colour.
const overlayLayers = (hands: readonly Dot[], rest: readonly Dot[]): Layers => {
  const painted = (dots: readonly Dot[]) => {
    const s = blank();
    for (const [at, colour] of dots) put(s, at, colour);
    return s;
  };
  return {
    ...(hands.length > 0 && { skin: painted(hands) }),
    ...(rest.length > 0 && { fixed: painted(rest) }),
  };
};

// One sprite for each layer a piece has across its frames.
const partSprites = (
  piece: string,
  dir: Facing,
  frames: readonly Layers[],
  meta: SpriteMeta
): Sprite[] =>
  [...new Set(frames.flatMap(layers => typedKeys(layers)))].map(tint => ({
    name: layerName(
      PLAYER,
      piece,
      tint === "fixed" ? tint : unsafeColourName(tint),
      dir
    ),
    frames: frames.map(layers => layers[tint] ?? blank()),
    ...meta,
    // Never seen as it is, so it takes the player's own zoomed-out colour.
    colour: PALETTE.flat.player,
  }));

// The body's pieces, each in every facing before the next, so that the options
// for one layer sit together in the atlas.
const bodyParts = typedKeys(characterPieces("down", 0)).flatMap(piece =>
  DIRS.flatMap(dir =>
    partSprites(
      piece,
      dir,
      [0, 1].map(frame => characterPieces(dir, frame)[piece] ?? {}),
      WALK
    )
  )
);

// What a player holds or reaches with, drawn behind or in front of the body.
const OVERLAY_SIDES = tuple("behind", "front");

const gatherParts = OVERLAY_SIDES.flatMap(side =>
  DIRS.flatMap(dir => {
    const swings = SWINGS[SWING_OF[dir]];
    return partSprites(
      `gather_${side}`,
      dir,
      swings.map(swing => {
        // A tool is held by its first pixel.
        const [hand, ...tool] = swung(
          dir,
          PLAYER_GRIP,
          swing,
          PALETTE.tint.mid
        )[side];
        return overlayLayers(hand == null ? [] : [hand], tool);
      }),
      { ...GATHER, poses: swings.map(({ lift }) => lift) }
    );
  })
);

const processParts = OVERLAY_SIDES.flatMap(side =>
  DIRS.flatMap(dir => {
    const beats = BEATS[SWING_OF[dir]];
    return partSprites(
      `process_${side}`,
      dir,
      beats.map(beat => {
        const hands = handled(dir, PLAYER_HANDS, beat, PALETTE.tint.mid)[side];
        return overlayLayers(hands, []);
      }),
      { ...PROCESS, poses: beats.map(({ lift }) => lift) }
    );
  })
);

// Every sprite of a robot shares one zoomed-out colour.
const ROBOT = { colour: PALETTE.flat.robot };

export const entities = [
  ...directional("robot", 2, robot, { ...WALK, ...ROBOT }),
  ...gatherSprites("robot", robot, [13, 9], PALETTE.robot.light, ROBOT),
  ...energySprites("robot", robot, ROBOT),
  // Players have no sprite of their own: the client builds each from these.
  ...bodyParts,
  ...gatherParts,
  ...processParts,
];
