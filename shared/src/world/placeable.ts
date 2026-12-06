import { checkExhausted } from "niall-utils/core";
import { Vector } from "vectyped";

import {
  getDataConfig,
  type Placeable,
  type PlacementRule,
} from "../config/index.ts";
import type { ItemType } from "../item/types.ts";
import { createPile, pileAt } from "./entity/pile.ts";
import { createRobot } from "./entity/robot.ts";
import type { EntityType } from "./entity/types.ts";
import type { World } from "./index.ts";
import { regionIdsToWorldPos, worldPosToRegionIds } from "./region.ts";
import type { StructureType } from "./structure/types.ts";
import type { Tile } from "./terrain/types.ts";

/** The kind of thing which gets placed. */
export type PlacedKind =
  | { domain: "entity"; type: EntityType }
  | { domain: "structure"; type: StructureType };

type Creator = (world: World, position: Vector<2>) => unknown;

/** What puts each kind of thing into the world. */
const creators: {
  entity: Partial<Record<EntityType, Creator>>;
  structure: Partial<Record<StructureType, Creator>>;
} = {
  entity: { robot: createRobot, pile: createPile },
  structure: {},
};

const creatorOf = (kind: PlacedKind): Creator | undefined =>
  kind.domain === "entity"
    ? creators.entity[kind.type]
    : creators.structure[kind.type];

/** Whether a structure stands on `tile`, or a belt runs over it. */
const hasStructure = (world: World, tile: Vector<2>): boolean => {
  const [regionId] = worldPosToRegionIds(...tile.toArray());
  const standing = world.structures.optGet(regionId)?.keys().toArray() ?? [];
  return (
    standing.some(id =>
      Vector.create(...regionIdsToWorldPos(regionId, id))
        .floor()
        .equals(tile)
    ) ||
    world.structures.structureAt(
      "conveyor",
      ...tile.copy().add(0.5).toArray()
    ) != null
  );
};

const ruleAllows = (rule: PlacementRule, tile: Tile): boolean => {
  switch (rule.type) {
    case "allowedTiles":
      return rule.tiles.has(tile);

    case "deniedTiles":
      return !rule.tiles.has(tile);

    default:
      return checkExhausted(rule);
  }
};

/**
 * What placing `itemType` at `position` would put there, if that's allowed: with
 * no structure or pile already there, and within every rule of the item. A
 * tile which isn't loaded is within none.
 */
export const placeableAt = (
  world: World,
  itemType: ItemType,
  position: Vector<2>
): Placeable | null => {
  const placeable = getDataConfig().placing.placeables.get(itemType);
  if (placeable == null || creatorOf(placeable) == null) return null;

  const spot = position.copy().floor();
  const tile = world.terrain.optTileAt(...spot.toArray());
  return !hasStructure(world, spot) &&
    pileAt(world, spot) == null &&
    placeable.rules.every(rule => tile != null && ruleAllows(rule, tile))
    ? placeable
    : null;
};

/** Puts what `placeable` places into the world at `position`. */
export const place = (
  world: World,
  placeable: Placeable,
  position: Vector<2>
): void => {
  creatorOf(placeable)?.(world, position);
};
