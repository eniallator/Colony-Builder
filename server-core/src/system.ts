import {
  facingDirOf,
  facingOf,
  getDataConfig,
  moveItems,
  predictionSystems,
  type System,
} from "@colony-builder/shared";
import { typedKeys } from "niall-utils/data";
import { Vector } from "vectyped";

import { portSystem, processSystem } from "./process/index.ts";
import type { State } from "./state.ts";
import { taskSystem } from "./task/index.ts";

export type ServerSystem = System<State>;
// no-named-type: this is the name; taking the parameter keeps the two in step.
export type ServerSystemContext = Parameters<ServerSystem>[0];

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

  // A player takes what's near them.
  const players = world.entities
    .query("inventory", "type", "position")
    .filter(id => world.entities.get(id, "type") === "player")
    .map(id => {
      const position = world.entities.get(id, "position");
      return {
        id,
        spot: position,
        reaches: (at: Vector<2>) => position.sqrDistTo(at) <= pickupSqrRadius,
      };
    });

  // A site takes what a belt brings to its input port.
  const sites = world.entities
    .query("result", "process", "inventory", "position")
    .flatMap(id => {
      if (world.entities.get(id, "process").type !== "queued") return [];

      const { facing } = world.entities.get(id, "result");
      const { width, height } = world.entities.get(id, "bounds");
      const ahead = facingDirOf[facing];
      // Facing right, the port is the top left tile. Turned, it moves round.
      const across = Vector.create(-ahead.y(), ahead.x());
      const spot = world.entities
        .get(id, "position")
        .copy()
        .add(
          ahead.copy().multiply((1 - width) / 2),
          across.multiply((1 - height) / 2)
        );
      const feeder = spot.copy().sub(ahead).toArray();
      const belt = world.structures.structureAt(...feeder, "conveyor");
      if (belt?.data.facing !== facing) return [];

      const tile = spot.copy().floor();
      return [
        {
          id,
          spot,
          reaches: (at: Vector<2>) => at.copy().floor().equals(tile),
        },
      ];
    });

  for (const { id, spot, reaches } of [...players, ...sites]) {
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

      if (typedKeys(lying.items).every(tpe => lying.items[tpe] == null)) {
        world.entities.despawn(pickupId);
      } else if (taken.length > 0) {
        world.entities.add(pickupId, "inventory", lying);
      }
    }
  }
};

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
    lastPositions.set(id, position.copy());
    const facing =
      last != null ? facingOf(position.copy().sub(last)) : undefined;
    if (facing != null) world.entities.add(id, "facing", facing);
  }
};

export const serverSystems: ServerSystem[] = [
  ...predictionSystems(taskSystem),
  processSystem,
  portSystem,
  pickupSystem,
  // Last, to see where everything has moved to.
  facingSystem,
];
