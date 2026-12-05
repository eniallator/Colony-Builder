import type { Vector } from "vectyped";

import { IDLE_PROCESS } from "../../process/index.ts";
import type { World } from "../index.ts";
import type { EntityId } from "./types.ts";

/** The pile over the tile at `position`, if there is one. */
export const pileAt = (
  world: World,
  position: Vector<2>
): EntityId | undefined => {
  const tile = position.copy().floor();
  return world.entities
    .query("inventory", "type", "position")
    .find(
      id =>
        world.entities.get(id, "type") === "pile" &&
        world.entities.get(id, "position").copy().floor().equals(tile)
    );
};

/**
 * Puts an empty pile over the tile at `position`. It stays where it is: players
 * don't collect it in passing, and belts don't carry it off.
 */
export const createPile = (world: World, position: Vector<2>): EntityId =>
  world.entities.spawn({
    type: "pile",
    position: position.copy().floor().add(0.5),
    inventory: {},
    process: IDLE_PROCESS,
  });
