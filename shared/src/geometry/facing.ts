import { raise, tuple } from "niall-utils/core";
import { positiveMod } from "niall-utils/math";
import { vector } from "vectyped/functional";

import { encOneOf } from "../encoding/index.ts";
import type { Pos } from "./pos.ts";

/** In clockwise order, starting from the facing things are drawn in. */
export const FACINGS = tuple("right", "down", "left", "up");
export type Facing = (typeof FACINGS)[number];

export const encFacing = encOneOf(FACINGS);

export const facingToVec: Record<Facing, Pos> = {
  right: [1, 0],
  down: [0, 1],
  left: [-1, 0],
  up: [0, -1],
};

/** How many clockwise quarter turns take right round to `facing`. */
export const turnsOf = (facing: Facing): number => FACINGS.indexOf(facing);

/** The facing `turns` clockwise quarter turns on from `facing`. */
export const turnedFacing = (facing: Facing, turns: number = 1): Facing =>
  FACINGS[positiveMod(turnsOf(facing) + turns, FACINGS.length)] ??
  raise(new Error("No such facing"));

const FACING_EPSILON = 1e-9;
const DELTA_MULTIPLIER = 1 / Math.sqrt(2);
export const facingOf = (delta: Pos): Facing | undefined => {
  const facingMin =
    vector.getMagnitude(delta) * DELTA_MULTIPLIER - FACING_EPSILON;
  return facingMin > 0
    ? FACINGS.find(
        facing => vector.dot(delta, facingToVec[facing]) >= facingMin
      )
    : undefined;
};
