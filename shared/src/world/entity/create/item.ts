import { getWorldConfig } from "../../../config/index.ts";
import type { Pos } from "../../../geometry/pos.ts";
import type { Item } from "../../../item/index.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";

/**
 * Puts `item` on the ground at `position`. Whoever dropped it, if anyone, is
 * denied picking it up until they've left it.
 */
export const createItem = (
  world: World,
  { type, ...value }: Item,
  position: Pos,
  droppedBy?: EntityId
): EntityId => {
  const { entities } = getWorldConfig();

  return world.entities.spawn({
    type: "item",
    position,
    bounds: entities.bounds.item,
    canPickup: true,
    pickupDenied: droppedBy,
    conveyable: true,
    inventory: { items: { [type]: value } },
  });
};
