import { Vector } from "vectyped";

import { getDataConfig } from "../../config/index.ts";
import { facingDirOf } from "../../facing.ts";
import type { System } from "../../system/index.ts";
import { conveyorHead } from "./helpers.ts";

const TURN_RADIUS = 0.5;

export const conveyorMovementSystem: System = ({ world, time }) => {
  const { speed, centerSnapDistance } = getDataConfig().conveyor;

  for (const id of world.entities.query("conveyable", "position")) {
    const position = world.entities.get(id, "position");

    const belt = world.structures.structureAt(
      position.x(),
      position.y(),
      "conveyor"
    );
    if (belt == null) continue;

    const direction = facingDirOf[belt.data.facing];
    const toCenter = conveyorHead(Vector.create(...belt.worldPos), belt.data)
      .sub(position)
      .map((n, i) => (direction.valueOf(i) === 0 ? n : 0));
    const distFromCenter = Math.abs(toCenter.sum());

    if (distFromCenter <= centerSnapDistance) {
      world.entities.add(
        id,
        "position",
        position
          .copy()
          .add(toCenter, direction.copy().multiply(time.delta, speed))
      );
    } else {
      const turn = Math.min(1, distFromCenter / TURN_RADIUS);
      const heading = direction
        .copy()
        .multiply(1 - turn)
        .add(toCenter.getNorm().multiply(Math.sqrt(1 - (1 - turn) ** 2)));
      world.entities.add(
        id,
        "position",
        position.copy().add(heading.multiply(time.delta, speed))
      );
    }
  }
};
