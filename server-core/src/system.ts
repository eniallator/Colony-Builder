import {
  facingOf,
  mergeInventories,
  PICKUP_SQR_RADIUS,
  predictionSystems,
  type System,
} from "@colony-builder/shared";

import type { State } from "./state.ts";
import { taskSystem } from "./task/index.ts";

export type ServerSystem = System<{ state: State }>;

export const pickupSystem: ServerSystem = ({ world }) => {
  // Whoever dropped an item can pick it up again once they've left it.
  for (const id of world.entities.query("pickupDenied", "position")) {
    const dropper = world.entities.optGet(
      world.entities.get(id, "pickupDenied"),
      "position"
    );
    const position = world.entities.get(id, "position");
    // A dropper who has gone altogether counts as having left.
    if (dropper == null || dropper.sqrDistTo(position) > PICKUP_SQR_RADIUS) {
      world.entities.delete(id, "pickupDenied");
    }
  }

  for (const id of world.entities.query("inventory", "type", "position")) {
    if (world.entities.optGet(id, "type") !== "player") continue;

    const pos = world.entities.get(id, "position");
    const inventory = world.entities.get(id, "inventory");

    const nearbyPickups = world.entitiesAround(pos.x(), pos.y(), 3, [
      "canPickup",
      "inventory",
    ]);

    for (const pickupId of nearbyPickups) {
      if (world.entities.optGet(pickupId, "pickupDenied") === id) continue;

      const pickupPos = world.entities.get(pickupId, "position");
      const pickupInventory = world.entities.get(pickupId, "inventory");

      if (pos.sqrDistTo(pickupPos) <= PICKUP_SQR_RADIUS) {
        const remainingInventory = mergeInventories(pickupInventory, inventory);
        world.entities.add(id, "inventory", inventory);

        if (remainingInventory == null) world.entities.despawn(pickupId);
        else world.entities.add(pickupId, "inventory", remainingInventory);
      }
    }
  }
};

/**
 * Turns each entity which has moved to face the way it went. Only dirty
 * entities are looked at, as moving one makes it dirty.
 */
export const facingSystem: ServerSystem = ({ world, state }) => {
  const { lastPositions } = state;
  for (const id of world.entities.peekDirtyEntities()) {
    const position = world.entities.optGet(id, "position");
    // Gone, or it doesn't face any way.
    if (position == null || world.entities.optGet(id, "facing") == null) {
      lastPositions.delete(id);
      continue;
    }

    const last = lastPositions.get(id);
    lastPositions.set(id, position.copy());
    const facing =
      last != null ? facingOf(position.copy().sub(last)) : undefined;
    if (facing != null) world.entities.add(id, "facing", facing);
  }
};

export const serverSystems: ServerSystem[] = [
  ...predictionSystems(taskSystem),
  pickupSystem,
  // Last, to see where everything has moved to.
  facingSystem,
];
