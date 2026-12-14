import { tuple } from "niall-utils/core";
import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";

import type { Pos } from "../pos.ts";
import type { Bounds } from "./types.ts";

export const TILE_BOUNDS: Readonly<Bounds> = { width: 1, height: 1 };

/** The top left corner of `bounds` centred on `position`. */
export const posToCornerPos = (position: Pos, { width, height }: Bounds): Pos =>
  vector.sub(position, [width / 2, height / 2]);

/** The top left of every tile which `bounds` at `position` reaches into. */
export const tilesCovered = (position: Pos, bounds: Bounds): Pos[] => {
  const [cornerX, cornerY] = posToCornerPos(position, bounds);
  const span = (from: number, size: number) => {
    const first = Math.floor(from);
    const length = Math.ceil(from + size) - first;
    return typedRange(length).map(i => first + i);
  };
  const rows = span(cornerY, bounds.height);
  return span(cornerX, bounds.width).flatMap(x => rows.map(y => tuple(x, y)));
};

/** Whether the two share any area. Touching edges don't count. */
export const boundsOverlap = (
  position: Pos,
  { width, height }: Bounds,
  otherPosition: Pos,
  other: Bounds
): boolean => {
  const reach = vector.divide([width + other.width, height + other.height], 2);
  return vector.inBounds(
    vector.abs(vector.sub(position, otherPosition)),
    reach,
    0
  );
};
