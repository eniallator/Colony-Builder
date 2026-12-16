import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";

import { unsafeTilePos, type TilePos } from "../../world/space/tile.ts";
import { idxToPos, type Pos } from "../pos.ts";
import { unsafeBounds, type Bounds } from "./types.ts";

export const TILE_BOUNDS = unsafeBounds([1, 1]);

/** The top left corner of `bounds` centred on `position`. */
export const posToCornerPos = (position: Pos, bounds: Bounds): Pos =>
  vector.sub(position, vector.divide(bounds, 2));

/** The top left of every tile which `bounds` at `position` reaches into. */
export const tilesCovered = (position: Pos, bounds: Bounds): TilePos[] => {
  const corner = posToCornerPos(position, bounds);
  const first = vector.floor(corner);
  const size = vector.sub(vector.ceil(vector.add(corner, bounds)), first);
  return typedRange(size[0] * size[1]).map(i =>
    unsafeTilePos(vector.add(first, idxToPos(i, size[0])))
  );
};

/** Whether the two share any area. Touching edges don't count. */
export const boundsOverlap = (
  position: Pos,
  bounds: Bounds,
  otherPosition: Pos,
  other: Bounds
): boolean =>
  vector.inBounds(
    vector.abs(vector.sub(position, otherPosition)),
    vector.divide(vector.add(bounds, other), 2),
    0
  );
