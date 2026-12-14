import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { System } from "../types.ts";

export const selfMovementSystem: System = ({ world: { entities }, time }) => {
  for (const id of entities.query("destination", "speed", "position")) {
    const des = entities.get(id, "destination");
    const speed = entities.get(id, "speed");
    const pos = entities.get(id, "position");

    const targetMag = speed * time.delta;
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
