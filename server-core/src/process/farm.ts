import {
  getDataConfig,
  idxToPos,
  isClearAt,
  TILE_BOUNDS,
  worldPosToRegionIds,
  type CropType,
  type EntityId,
  type Item,
  type PlacementRule,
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
 * `crop` grows on, or with none, harvests a grown plant of it and sows its plot
 * again. Gives back what was harvested.
 */
export const tendField = (
  world: World,
  farm: EntityId,
  crop: CropType,
  now: number
): Item[] => {
  const { drops, farming, generation } = getDataConfig();
  const plots = plotsOf(world, farm);
  const sow = (plot: Pos) => {
    world.structures.addStructureAt(plot, {
      type: crop,
      data: { growthEndsAt: now + farming.crops[crop].duration },
    });
  };

  const rules: PlacementRule[] = [
    {
      type: "allowedTiles",
      tiles: generation.biomes.growsOn.get(crop) ?? new Set(),
    },
  ];
  const free = plots.find(plot => isClearAt(world, plot, TILE_BOUNDS, rules));
  if (free != null) {
    sow(free);
    return [];
  }

  for (const plot of plots) {
    const plant = world.structures.structureAt(plot, crop);
    if (plant == null || (plant.data?.growthEndsAt ?? 0) > now) continue;

    world.structures.deleteStructure(...worldPosToRegionIds(plant.worldPos));
    sow(plot);
    const drop = drops.structures.get(crop);
    return drop != null ? [rollDrop(drop)] : [];
  }
  return [];
};
