import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getWorldConfig } from "../../config/index.ts";
import { encMovingEntityType } from "../../world/entity/types.ts";
import type { System } from "../types.ts";

export const selfMovementSystem: System = ({ world, time }) => {
  const { entities } = world;
  const { speeds } = getWorldConfig().entities;
  for (const id of world.querySimulated("destination", "type", "position")) {
    const type = entities.get(id, "type");
    if (!encMovingEntityType.guard(type)) continue;

    const des = entities.get(id, "destination");
    const pos = entities.get(id, "position");

    const targetMag = speeds[type] * time.delta;
    const diff = vector.sub(des, pos);

    if (vector.getSquaredMagnitude(diff) > targetMag ** 2) {
      const nextPos = pipe(
        diff,
        vector.setMagnitude(targetMag),
        vector.add(pos)
      );
      entities.add(id, "position", nextPos);
    } else {
      entities.add(id, "position", des);
      entities.delete(id, "destination");
    }
  }
};
