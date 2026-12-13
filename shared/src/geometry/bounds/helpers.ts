import { tuple } from "niall-utils/core";
import { typedRange } from "niall-utils/data";
import type { Vector } from "vectyped/classes";

import type { Bounds } from "./types.ts";

export const TILE_BOUNDS: Bounds = { width: 1, height: 1 };

/** The top left corner of `bounds` centred on `position`. */
export const posToCornerPos = (
  position: Vector<2>,
  { width, height }: Bounds
): Vector<2> => position.copy().sub([width / 2, height / 2]);

/** The top left of every tile which `bounds` at `position` reaches into. */
export const tilesCovered = (
  position: Vector<2>,
  bounds: Bounds
): [x: number, y: number][] => {
  const corner = posToCornerPos(position, bounds);
  const span = (from: number, size: number) => {
    const first = Math.floor(from);
    const length = Math.ceil(from + size) - first;
    return typedRange(length).map(i => first + i);
  };
  const rows = span(corner.y(), bounds.height);
  return span(corner.x(), bounds.width).flatMap(x =>
    rows.map(y => tuple(x, y))
  );
};

/** Whether the two share any area. Touching edges don't count. */
export const boundsOverlap = (
  position: Vector<2>,
  { width, height }: Bounds,
  otherPosition: Vector<2>,
  other: Bounds
): boolean =>
  2 * Math.abs(position.x() - otherPosition.x()) < width + other.width &&
  2 * Math.abs(position.y() - otherPosition.y()) < height + other.height;
