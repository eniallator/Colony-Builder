import type { Vector } from "vectyped";

import type { ItemId } from "../item/types.ts";
import { createRobot } from "./entity/robot.ts";
import type { EntityType } from "./entity/types.ts";
import type { World } from "./index.ts";
import type { StructureType } from "./structure/types.ts";

/** One thing a spot must satisfy for something to be placed there. */
export type PlacementRule = (world: World, position: Vector<2>) => boolean;

/** The kind of thing which gets placed. */
export type PlacedKind =
  | { domain: "entity"; type: EntityType }
  | { domain: "structure"; type: StructureType };

export type Placeable = PlacedKind & {
  /** Puts it into the world. */
  place: (world: World, position: Vector<2>) => void;
  /** All of these must allow the spot. */
  rules: PlacementRule[];
};

/** The items which can be placed. */
export const placeables: Partial<Record<ItemId, Placeable>> = {
  robot: { domain: "entity", type: "robot", place: createRobot, rules: [] },
};

/** What placing `itemId` at `position` would put there, if that's allowed. */
export const placeableAt = (
  world: World,
  itemId: ItemId,
  position: Vector<2>
): Placeable | null => {
  const placeable = placeables[itemId];
  return placeable?.rules.every(rule => rule(world, position)) === true
    ? placeable
    : null;
};
