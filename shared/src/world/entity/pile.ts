import type { Vector } from "vectyped";

import { getDataConfig } from "../../config/index.ts";
import { IDLE_PROCESS } from "../../process/index.ts";
import type { World } from "../index.ts";
import type { EntityId } from "./types.ts";

/** The pile covering `position`, if there is one. */
export const pileAt = (
  world: World,
  position: Vector<2>
): EntityId | undefined =>
  world.lookup
    .at(...position.toArray())
    .flatMap(occupant => (occupant.domain === "entity" ? [occupant.id] : []))
    .find(id => world.entities.get(id, "type") === "pile");

/**
 * Puts an empty pile at `position`. It stays where it is: players don't collect
 * it in passing, and belts don't carry it off.
 */
export const createPile = (world: World, position: Vector<2>): EntityId =>
  world.entities.spawn({
    type: "pile",
    position,
    bounds: getDataConfig().entities.bounds.pile,
    inventory: {},
    process: IDLE_PROCESS,
  });
