import {
  getDataConfig,
  idxToPos,
  isClearAt,
  TILE_BOUNDS,
  worldPosToRegionIds,
  type EntityId,
  type Item,
  type PlacementRule,
  type PlantType,
  type Pos,
  type World,
} from "@colony-builder/shared";
import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";

import { rollDrop } from "../task/helpers.ts";

// The middle of each tile of the field round `farm`.
const plotsOf = (world: World, farm: EntityId): Pos[] => {
  const { reach } = getDataConfig().farming;
  const bounds = world.entities.get(farm, "bounds");
  const corner = vector.sub(
    world.entities.get(farm, "position"),
    vector.divide(bounds, 2)
  );
  const [width, height] = vector.add(bounds, 2 * reach);

  return typedRange(width * height)
    .map(i =>
      vector.add(vector.sub(corner, reach), vector.add(idxToPos(i, width), 0.5))
    )
    .filter(plot => !vector.inBounds(plot, bounds, corner));
};

/**
 * Sees to one plot of the field round `farm`: sows a free plot whose ground
 * `plant` grows on, or with none, harvests a grown one and sows its plot again.
 * Gives back what was harvested.
 */
export const tendField = (
  world: World,
  farm: EntityId,
  plant: PlantType,
  now: number
): Item[] => {
  const { drops, farming, structures } = getDataConfig();
  const plots = plotsOf(world, farm);
  const sow = (plot: Pos) => {
    world.structures.addStructureAt(plot, {
      type: plant,
      data: { growthEndsAt: now + farming.plants[plant].duration },
    });
  };

  const rules: PlacementRule[] = [
    {
      type: "allowedTiles",
      tiles: structures.placeableOn[plant] ?? [],
    },
  ];
  const free = plots.find(plot => isClearAt(world, plot, TILE_BOUNDS, rules));
  if (free != null) {
    sow(free);
    return [];
  }

  for (const plot of plots) {
    const sown = world.structures.structureAt(plot, plant);
    if (sown == null || (sown.data?.growthEndsAt ?? 0) > now) continue;

    world.structures.deleteStructure(...worldPosToRegionIds(sown.worldPos));
    sow(plot);
    const drop = drops.structures[plant];
    return drop != null ? [rollDrop(drop)] : [];
  }
  return [];
};
