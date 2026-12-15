import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getDataConfig } from "../../config/index.ts";
import { unsafeBounds } from "../../geometry/bounds/index.ts";
import { facingOf, facingToVec } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import { conveyorHead } from "../../world/structure/helpers.ts";
import type { System } from "../types.ts";

const TURN_RADIUS = 0.5;

/**
 * Carries what's on a belt along it, towards its middle. Something with another
 * thing close in front waits for it.
 */
export const conveyorMovementSystem: System = ({ world, time }) => {
  const { speed, centerSnapDistance, spacing } = getDataConfig().conveyor;
  const nearby = unsafeBounds([2 * spacing, 2 * spacing]);

  for (const id of world.entities.query("conveyable", "position")) {
    const position = world.entities.get(id, "position");

    const belt = world.structures.structureAt(position, "conveyor");
    if (belt == null) continue;

    const { facing } = belt.data;
    const direction = facingToVec[facing];
    // Only what is across the belt, which is the way it pulls to the middle.
    const across = pipe(
      direction,
      vector.abs,
      vector.multiply(-1),
      vector.add(1)
    );
    const toCenter = pipe(
      conveyorHead(belt.worldPos, belt.data),
      vector.sub(position),
      vector.multiply(across)
    );
    const distFromCenter = Math.abs(vector.sum(toCenter));

    let step: Pos;
    if (distFromCenter <= centerSnapDistance) {
      step = pipe(
        direction,
        vector.multiply(time.delta),
        vector.multiply(speed),
        vector.add(toCenter)
      );
    } else {
      const turn = Math.min(1, distFromCenter / TURN_RADIUS);
      step = pipe(
        direction,
        vector.multiply(1 - turn),
        vector.add(
          pipe(
            toCenter,
            vector.normalise,
            vector.multiply(Math.sqrt(1 - (1 - turn) ** 2))
          )
        ),
        vector.multiply(time.delta),
        vector.multiply(speed)
      );
    }
    const next = vector.add(position, step);

    const blocked = world.lookup.overlapping(next, nearby).some(occupant => {
      if (
        occupant.domain !== "entity" ||
        occupant.id === id ||
        world.entities.optGet(occupant.id, "conveyable") == null
      ) {
        return false;
      }

      const other = world.entities.get(occupant.id, "position");
      // In front is the way the belt runs. Of two in the same spot, the older
      // one counts as in front.
      const heading =
        facingOf(vector.sub(other, position)) ??
        (occupant.id < id ? facing : undefined);
      return heading === facing && vector.sqrDistTo(other, next) < spacing ** 2;
    });
    if (!blocked) world.entities.add(id, "position", next);
  }
};
