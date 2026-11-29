import { TASK_RADIUS } from "@colony-builder/shared";
import { Vector } from "vectyped";

import type { EntityParams } from "./types.ts";

const DESTINATION_EPSILON = 1e-3;

export const centreOf = (tile: Vector<2>): Vector<2> =>
  Vector.fill(2, 0.5).add(tile);

export const isInRange = (
  entity: EntityParams,
  point: Vector<2>,
  radius: number = TASK_RADIUS
): boolean => entity.position.sqrDistTo(point) <= radius ** 2;

/** Where `entity` walks to in order to be in range of `point`. */
export const destinationFor = (
  entity: EntityParams,
  point: Vector<2>,
  radius: number = TASK_RADIUS
): Vector<2> =>
  point
    .copy()
    .lerp(
      (radius - DESTINATION_EPSILON) / entity.position.distTo(point),
      entity.position
    );
