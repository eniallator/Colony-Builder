import { facingOf } from "@colony-builder/shared";
import { vector } from "vectyped/functional";

import type { ServerSystem } from "./types.ts";

/**
 * Turns each entity which has moved to face the way it went. Only dirty
 * entities are looked at, as moving one makes it dirty.
 */
export const facingSystem: ServerSystem = ({ world, lastPositions }) => {
  for (const id of world.entities.peekDirtyEntities()) {
    const position = world.entities.optGet(id, "position");
    // Gone, or it doesn't face any way.
    if (position == null || world.entities.optGet(id, "facing") == null) {
      lastPositions.delete(id);
      continue;
    }

    const last = lastPositions.get(id);
    lastPositions.set(id, position);
    const facing =
      last != null ? facingOf(vector.sub(position, last)) : undefined;
    if (facing != null) world.entities.add(id, "facing", facing);
  }
};
