// Copper pipes on iron brackets, drawn for each way a tile of one can run. Sprite
// names come from the game (`conduitSpriteName`), so the renderer finds what is
// drawn here.

import { vector } from "vectyped/functional";

import {
  conduitBends,
  conduitSpriteName,
  type ConduitBend,
} from "../../../client/src/render/sprites/structure-sprites.ts";
import {
  FACINGS,
  facingToVec,
  turnedFacing,
  type Facing,
} from "../../../shared/src/geometry/facing.ts";
import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import { blank, put, TILE } from "../core.ts";
import { PALETTE } from "../palette.ts";
import type { Sprite } from "./define.ts";

// How far from its middle the pipe reaches, its outline included.
const RADIUS = 4;
// How far the pipe stands above its shadow, in px.
const RAISE_PX = 3;
const SHADOW_ALPHA = 100;

// A bracket's half width across the pipe, and half length along it.
const BRACKET = { across: 7, along: 2 };

const [copperMid, copperLight, copperHi] = PALETTE.copper;
const [ironMid, ironLight, ironHi] = PALETTE.ore;
const BRACKET_BANDS = [ironHi, ironLight, ironMid, ironMid];

// Where a pixel is on a pipe: its offset across it, which way across points,
// and how far along a straight one it is from the middle of the tile.
interface PipePixel {
  across: number;
  normal: Pos;
  along?: number;
}

// Where `pos` is on the pipe joining the edges of the tile on the `from` and
// `to` sides.
const onPipe = (pos: Pos, from: Facing, to: Facing): PipePixel => {
  const middle = TILE / 2;
  const [x, y] = vector.add(pos, 0.5);
  if (turnedFacing(from, 2) === to) {
    return facingToVec[to][0] === 0
      ? { across: x - middle, normal: [1, 0], along: y - middle }
      : { across: y - middle, normal: [0, 1], along: x - middle };
  }

  // A corner is a quarter ring round the corner of the tile between its edges.
  const centre = vector.multiply(
    vector.add(vector.add(facingToVec[from], facingToVec[to]), 1),
    middle
  );
  const offset = vector.sub([x, y], centre);
  const distance = vector.getMagnitude(offset);
  return { across: distance - middle, normal: vector.divide(offset, distance) };
};

// The colour of the pipe's round surface, `u` of the way from its middle to its
// side towards `normal`, lit from the top left.
const shade = (u: number, [x, y]: Pos) => {
  const lit = -(x + y) * 0.6 * u + 0.8 * Math.sqrt(1 - u ** 2);
  if (lit > 0.9) return copperHi;
  if (lit > 0.7) return copperLight;
  return lit > 0.35 ? copperMid : PALETTE.copperDark;
};

// What is solid at `pos`, if anything: the pipe, or else a bracket under it.
const colourAt = (pos: Pos, from: Facing, to: Facing) => {
  const { across, normal, along } = onPipe(pos, from, to);
  const reach = Math.abs(across);

  if (reach < RADIUS) {
    return reach > RADIUS - 1
      ? PALETTE.outline
      : shade(across / (RADIUS - 1), normal);
  }

  if (
    along == null ||
    Math.abs(along) >= BRACKET.along ||
    reach >= BRACKET.across
  ) {
    return undefined;
  }
  if (Math.abs(along) > BRACKET.along - 1 || reach > BRACKET.across - 1) {
    return PALETTE.outline;
  }
  return BRACKET_BANDS[
    Math.floor(
      ((across + BRACKET.across) / (2 * BRACKET.across)) * BRACKET_BANDS.length
    )
  ];
};

// A tile of pipe running from the `from` side to the `to` side.
const piece = (from: Facing, to: Facing) => {
  const pixels = blank();
  for (let i = 0; i < TILE ** 2; i++) {
    const at = idxToPos(i, TILE);
    const solid = colourAt(at, from, to);
    if (solid != null) {
      put(pixels, at, solid);
      continue;
    }

    // What casts a shadow here, which past the top edge is what the pipe going
    // that way carries on with.
    const [x, y] = vector.sub(at, [0, RAISE_PX]);
    if (y < 0 && from !== "up" && to !== "up") continue;

    if (colourAt([x, Math.max(y, 0)], from, to) != null) {
      put(pixels, at, PALETTE.outline, SHADOW_ALPHA);
    }
  }
  return pixels;
};

// The side of the tile a pipe facing `facing` comes in from.
const sideOf = (facing: Facing, bend: ConduitBend | null): Facing =>
  turnedFacing(facing, bend == null ? 2 : bend === "anticlockwise" ? -1 : 1);

export const pipes = FACINGS.flatMap(facing =>
  [null, ...conduitBends].map((bend): Sprite => ({
    name: conduitSpriteName("pipe", facing, bend),
    frames: [piece(sideOf(facing, bend), facing)],
    colour: PALETTE.flat.pipe,
  }))
);
