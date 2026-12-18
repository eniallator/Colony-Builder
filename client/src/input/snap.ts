import { idxToPos, type Pos, type World } from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

// Finds the spots near a point which it may snap to, for one purpose. It is
// given how far it will snap, to know how far to look.
export type SnapSource = (world: World, point: Pos, distance: number) => Pos[];

// The centres of the tiles around `point`, as far as `distance` reaches.
export const tilesNear = (point: Pos, distance: number): Pos[] => {
  const reach = Math.ceil(distance);
  const side = 2 * reach + 1;
  const first = pipe(point, vector.floor, vector.sub(reach), vector.add(0.5));
  return Array.from({ length: side ** 2 }, (_, idx) =>
    vector.add(first, idxToPos(idx, side))
  );
};

/**
 * Where `point` snaps to: the nearest of the spots `sources` give, if one is
 * within `distance`, and otherwise `point` itself.
 */
export const snapped = (
  world: World,
  point: Pos,
  sources: readonly SnapSource[],
  distance: number
): Pos =>
  sources
    .flatMap(source => source(world, point, distance))
    .filter(spot => vector.distTo(spot, point) <= distance)
    .sort((a, b) => vector.distTo(a, point) - vector.distTo(b, point))[0] ??
  point;
