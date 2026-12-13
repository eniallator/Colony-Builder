import type { Vector } from "vectyped/classes";

import { getDataConfig } from "../../../config/index.ts";
import { IDLE_PROCESS } from "../../../process/index.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";

/**
 * Puts an empty pile at `position`. It stays where it is: players don't collect
 * it in passing, and belts don't carry it off.
 */
export const createPile = (world: World, position: Vector<2>): EntityId =>
  world.entities.spawn({
    type: "pile",
    position,
    bounds: getDataConfig().entities.bounds.pile,
    inventory: { items: {} },
    process: IDLE_PROCESS,
  });
