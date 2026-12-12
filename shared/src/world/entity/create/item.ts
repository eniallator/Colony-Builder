import type { Vector } from "vectyped";

import { getDataConfig } from "../../../config/index.ts";
import type { Item } from "../../../item/index.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";

/**
 * Puts `item` on the ground at `position`. Whoever dropped it, if anyone, is
 * denied picking it up until they've left it.
 */
export const createItem = (
  world: World,
  { type: tpe, ...value }: Item,
  position: Vector<2>,
  droppedBy?: EntityId
): EntityId =>
  world.entities.spawn({
    type: "item",
    position,
    bounds: getDataConfig().entities.bounds.item,
    canPickup: true,
    pickupDenied: droppedBy,
    conveyable: true,
    inventory: { items: { [tpe]: value } },
  });
