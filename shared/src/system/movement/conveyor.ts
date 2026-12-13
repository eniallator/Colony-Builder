import { Vector } from "vectyped/classes";

import { getDataConfig } from "../../config/index.ts";
import { facingOf, facingToVec } from "../../geometry/facing.ts";
import { conveyorHead } from "../../world/structure/helpers.ts";
import type { System } from "../types.ts";

const TURN_RADIUS = 0.5;

/**
 * Carries what's on a belt along it, towards its middle. Something with another
 * thing close in front waits for it.
 */
export const conveyorMovementSystem: System = ({ world, time }) => {
  const { speed, centerSnapDistance, spacing } = getDataConfig().conveyor;
  const nearby = { width: 2 * spacing, height: 2 * spacing };

  for (const id of world.entities.query("conveyable", "position")) {
    const position = world.entities.get(id, "position");

    const belt = world.structures.structureAt(
      position.x(),
      position.y(),
      "conveyor"
    );
    if (belt == null) continue;

    const { facing } = belt.data;
    const direction = facingToVec[facing];
    const toCenter = conveyorHead(Vector.create(...belt.worldPos), belt.data)
      .sub(position)
      .map((n, i) => (direction.valueOf(i) === 0 ? n : 0));
    const distFromCenter = Math.abs(toCenter.sum());

    let step: Vector<2>;
    if (distFromCenter <= centerSnapDistance) {
      step = direction.copy().multiply(time.delta, speed).add(toCenter);
    } else {
      const turn = Math.min(1, distFromCenter / TURN_RADIUS);
      step = direction
        .copy()
        .multiply(1 - turn)
        .add(toCenter.getNorm().multiply(Math.sqrt(1 - (1 - turn) ** 2)))
        .multiply(time.delta, speed);
    }
    const next = position.copy().add(step);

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
        facingOf(other.copy().sub(position)) ??
        (occupant.id < id ? facing : undefined);
      return heading === facing && other.sqrDistTo(next) < spacing ** 2;
    });
    if (!blocked) world.entities.add(id, "position", next);
  }
};
