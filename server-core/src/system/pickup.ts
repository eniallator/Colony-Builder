import {
  getWorldConfig,
  moveItems,
  portsAt,
  type Pos,
} from "@colony-builder/shared";
import { typedKeys } from "niall-utils/data";
import { vector } from "vectyped/functional";

import type { ServerSystem } from "./types.ts";

export const pickupSystem: ServerSystem = ({ world }) => {
  const { pickupSqrRadius } = getWorldConfig().items;

  // Whoever dropped an item can pick it up again once they've left it.
  for (const id of world.querySimulated("pickupDenied", "position")) {
    const dropper = world.entities.optGet(
      world.entities.get(id, "pickupDenied"),
      "position"
    );
    const position = world.entities.get(id, "position");
    // A dropper who has gone altogether counts as having left.
    if (
      dropper == null ||
      vector.sqrDistTo(dropper, position) > pickupSqrRadius
    ) {
      world.entities.delete(id, "pickupDenied");
    }
  }

  // A player takes what's near them, except what lies on a belt or at an input
  // port, which is the belt's to carry in.
  const players = world.entities
    .query("taskList", "inventory", "type", "position")
    .filter(id => world.entities.get(id, "type") === "player")
    .map(id => {
      const position = world.entities.get(id, "position");
      return {
        id,
        spot: position,
        reaches: (at: Pos) =>
          vector.sqrDistTo(position, at) <= pickupSqrRadius &&
          world.structures.structureAt(at, "conveyor") == null &&
          !portsAt(world, at).some(({ port }) => port.kind === "input"),
      };
    });

  for (const { id, spot, reaches } of players) {
    const inventory = world.entities.get(id, "inventory");
    const nearbyPickups = world.entitiesAround(spot, 3, [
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
