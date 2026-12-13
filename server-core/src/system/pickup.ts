import { getDataConfig, moveItems, portsAt } from "@colony-builder/shared";
import { typedKeys } from "niall-utils/data";
import type { Vector } from "vectyped/classes";

import type { ServerSystem } from "./types.ts";

export const pickupSystem: ServerSystem = ({ world }) => {
  const { pickupSqrRadius } = getDataConfig().items;

  // Whoever dropped an item can pick it up again once they've left it.
  for (const id of world.entities.query("pickupDenied", "position")) {
    const dropper = world.entities.optGet(
      world.entities.get(id, "pickupDenied"),
      "position"
    );
    const position = world.entities.get(id, "position");
    // A dropper who has gone altogether counts as having left.
    if (dropper == null || dropper.sqrDistTo(position) > pickupSqrRadius) {
      world.entities.delete(id, "pickupDenied");
    }
  }

  // A player takes what's near them, except what lies on a belt or at a port,
  // which is the belt's to carry in.
  const players = world.entities
    .query("taskList", "inventory", "type", "position")
    .filter(id => world.entities.get(id, "type") === "player")
    .map(id => {
      const position = world.entities.get(id, "position");
      return {
        id,
        spot: position,
        reaches: (at: Vector<2>) =>
          position.sqrDistTo(at) <= pickupSqrRadius &&
          world.structures.structureAt(at.x(), at.y(), "conveyor") == null &&
          portsAt(world, at).length === 0,
      };
    });

  for (const { id, spot, reaches } of players) {
    const inventory = world.entities.get(id, "inventory");
    const nearbyPickups = world.entitiesAround(spot.x(), spot.y(), 3, [
      "canPickup",
      "inventory",
    ]);

    for (const pickupId of nearbyPickups) {
      if (
        world.entities.optGet(pickupId, "pickupDenied") === id ||
        !reaches(world.entities.get(pickupId, "position"))
      ) {
        continue;
      }

      const lying = world.entities.get(pickupId, "inventory");
      const taken = moveItems(lying, inventory);
      if (taken.length > 0) world.entities.add(id, "inventory", inventory);

      if (typedKeys(lying.items).every(type => lying.items[type] == null)) {
        world.entities.despawn(pickupId);
      } else if (taken.length > 0) {
        world.entities.add(pickupId, "inventory", lying);
      }
    }
  }
};
