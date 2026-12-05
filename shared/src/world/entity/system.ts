import type { System } from "../../system/index.ts";

export const selfMovementSystem: System = ({ world: { entities }, time }) => {
  for (const id of entities.query("destination", "speed", "position")) {
    const des = entities.get(id, "destination");
    const speed = entities.get(id, "speed");
    const pos = entities.get(id, "position");

    const targetMag = speed * time.delta;
    const diff = des.copy().sub(pos);

    if (diff.getSquaredMagnitude() > targetMag ** 2) {
      const nextPos = pos.copy().add(diff.setMagnitude(targetMag));
      entities.add(id, "position", nextPos);
    } else {
      entities.add(id, "position", des.copy());
      entities.delete(id, "destination");
    }
  }
};
