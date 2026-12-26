import { getWorldConfig } from "../../../config/index.ts";
import type { Pos } from "../../../geometry/pos.ts";
import { IDLE_PROCESS } from "../../../process/index.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";

/**
 * Puts an empty pile at `position`. It stays where it is: players don't collect
 * it in passing, and belts don't carry it off.
 */
export const createPile = (world: World, position: Pos): EntityId => {
  const { entities } = getWorldConfig();

  return world.entities.spawn({
    type: "pile",
    position,
    bounds: entities.bounds.pile,
    inventory: { items: {} },
    process: IDLE_PROCESS,
  });
};
