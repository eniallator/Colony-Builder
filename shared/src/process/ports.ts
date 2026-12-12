import { Vector } from "vectyped";

import type { Bounds } from "../bounds/types.ts";
import { facingDirOf, turnsOf, type Facing } from "../facing.ts";

/** Where a building's belts meet it, as the centres of the tiles they use. */
export interface Ports {
  /** The tile items are taken in from. */
  input: Vector<2>;
  /** The tile just outside the building, which items are put down on. */
  output: Vector<2>;
}

/**
 * The ports of a building of `bounds` at `position`. Facing right, they are in
 * the top row, in on the left and out on the right, and they turn with it.
 */
export const portsOf = (
  position: Vector<2>,
  { width, height }: Bounds,
  facing: Facing
): Ports => {
  // A clockwise quarter turn about the centre takes (x, y) to (-y, x).
  const turn = (offset: Vector<2>) => {
    let turned = offset;
    for (let i = 0; i < turnsOf(facing); i++) {
      turned = Vector.create(-turned.y(), turned.x());
    }
    return turned.add(position);
  };

  return {
    input: turn(Vector.create(0.5 - width / 2, 0.5 - height / 2)),
    output: turn(Vector.create(width / 2 - 0.5, 0.5 - height / 2)).add(
      facingDirOf[facing]
    ),
  };
};
