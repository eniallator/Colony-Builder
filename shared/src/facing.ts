import { raise, tuple } from "niall-utils/core";
import { positiveMod } from "niall-utils/math";
import { Vector } from "vectyped";

import { encOneOf } from "./encoding/index.ts";

/** In clockwise order, starting from the facing things are drawn in. */
export const FACINGS = tuple("right", "down", "left", "up");
export type Facing = (typeof FACINGS)[number];

export const encFacing = encOneOf(FACINGS);

export const facingDirOf: Record<Facing, Vector<2>> = {
  up: Vector.UP,
  down: Vector.DOWN,
  left: Vector.LEFT,
  right: Vector.RIGHT,
};

/** How many clockwise quarter turns take right round to `facing`. */
export const turnsOf = (facing: Facing): number => FACINGS.indexOf(facing);

/** The facing `quarterTurns` clockwise quarter turns on from `facing`. */
export const turnedFacing = (facing: Facing, turns: number = 1): Facing =>
  FACINGS[positiveMod(turnsOf(facing) + turns, FACINGS.length)] ??
  raise(new Error("No such facing"));

const FACING_EPSILON = 1e-9;
const DELTA_MULTIPLIER = 1 / Math.sqrt(2);
export const facingOf = (delta: Vector<2>): Facing | undefined => {
  const facingMin = delta.getMagnitude() * DELTA_MULTIPLIER - FACING_EPSILON;
  return facingMin > 0
    ? FACINGS.find(facing => delta.dot(facingDirOf[facing]) >= facingMin)
    : undefined;
};
