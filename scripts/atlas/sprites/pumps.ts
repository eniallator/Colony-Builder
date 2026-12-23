// A copper pump on an iron float, drawn once facing up, the way it pumps. It is
// turned before it is lit, so the light stays top-left.

import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";

import { conduitSpriteName } from "../../../client/src/render/sprites/structure-sprites.ts";
import type { Facing } from "../../../shared/src/geometry/facing.ts";
import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  blank,
  byteAt,
  pixelAt,
  put,
  ROTATE,
  TILE,
  type Legend,
  type Mapping,
  type Pixels,
} from "../core.ts";
import { PALETTE } from "../palette.ts";
import { directional, still } from "./define.ts";
import { pipes } from "./pipes.ts";

// The iron float is marked `i`, and shaded once turned.
const BODY = [
  "................",
  "................",
  "...oHHHHHHHHo...",
  "....oooooooo....",
  "..ooiiiiiiiioo..",
  ".oiiooooooooiio.",
  ".oiommmmmmmmoio.",
  ".oiommmHHmmmoio.",
  ".oiommVVVVmmoio.",
  ".oiomVVmmVVmoio.",
  ".oioVVmmmmVVoio.",
  ".oioVmmmmmmVoio.",
  ".oiiooooooooiio.",
  "..ooiiiiiiiioo..",
  "....oooooooo....",
  "................",
];

const LEGEND: Legend = {
  o: PALETTE.outline,
  m: PALETTE.copper[1],
  V: PALETTE.conveyor.arrow,
  H: PALETTE.conveyor.arrowHi,
};

// How far the pipe reaches in from the edge the pump faces.
const SPOUT_PX = 4;
// How far the shadow falls below the pump, in px.
const SHADOW_PX = 2;
const SHADOW_ALPHA = 100;

// Where each pixel of a facing is on the drawing.
const DRAWN_AT: Record<Facing, Mapping> = {
  up: pos => pos,
  right: ROTATE.ccw,
  down: ROTATE.half,
  left: ROTATE.cw,
};

const [ironLo, iron, ironHi] = PALETTE.ore;

const pipeFrame = (facing: Facing): Pixels =>
  pipes.find(({ name }) => name === conduitSpriteName("pipe", facing))
    ?.frames[0] ?? raise(new Error(`no pipe facing ${facing}`));

const pump = (facing: Facing) => {
  const markAt = (pos: Pos) => {
    const [x, y] = DRAWN_AT[facing](pos);
    const mark = BODY[y]?.[x];
    return mark === "." ? undefined : mark;
  };
  const colourOf = (pos: Pos, mark: string) => {
    if (mark !== "i") {
      return LEGEND[mark] ?? raise(new Error(`no legend entry for "${mark}"`));
    }
    const differs = (step: Pos) => markAt(vector.add(pos, step)) !== mark;
    if (differs([0, -1]) || differs([-1, 0])) return ironHi;
    return differs([0, 1]) || differs([1, 0]) ? ironLo : iron;
  };

  const spout = pipeFrame(facing);
  const pixels = blank();
  for (let i = 0; i < TILE ** 2; i++) {
    const at = idxToPos(i, TILE);
    const mark = markAt(at);
    if (mark != null) {
      put(pixels, at, colourOf(at, mark));
      continue;
    }

    const [, depth] = DRAWN_AT[facing](at);
    const from = pixelAt(at);
    if (depth < SPOUT_PX && byteAt(spout, from + 3) > 0) {
      pixels.set(spout.subarray(from, from + 4), from);
    } else if (markAt(vector.sub(at, [0, SHADOW_PX])) != null) {
      put(pixels, at, PALETTE.outline, SHADOW_ALPHA);
    }
  }
  return pixels;
};

export const pumps = [
  ...directional("pump", 1, pump, { colour: PALETTE.flat.pump }),
  still("item_pump", pump("right"), { colour: PALETTE.flat.pumpItem }),
];
