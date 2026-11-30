import { Vector } from "vectyped";

import type { World } from "../index.ts";
import { regionIdsToWorldPos, worldPosToRegionIds } from "../region.ts";
import type { EntityId } from "./types.ts";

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

const hasPile = (world: World, tile: Vector<2>): boolean =>
  world.entities
    .query("type", "position")
    .some(
      id =>
        world.entities.get(id, "type") === "pile" &&
        world.entities.get(id, "position").copy().floor().equals(tile)
    );

/**
 * Whether a pile can be placed on the tile at `position`: loaded ground other
 * than water, with no structure or pile already on it.
 */
export const canPlacePile = (world: World, position: Vector<2>): boolean => {
  const tile = position.copy().floor();
  const terrain = world.terrain.optTileAt(...tile.toArray());
  return (
    terrain != null &&
    terrain !== "water" &&
    !hasStructure(world, tile) &&
    !hasPile(world, tile)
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
  });
