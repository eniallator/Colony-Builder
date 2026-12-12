import { getDataConfig } from "../config/holder.ts";
import type { EntityId } from "../world/entity/types.ts";
import type { World } from "../world/index.ts";
import { getRecipe, type RecipeId } from "./recipes.ts";

/** Whether `processor` holds every material of `recipe`. */
export const holdsMaterials = (
  world: World,
  processor: EntityId,
  recipe: RecipeId
): boolean => {
  const inventory = world.entities.optGet(processor, "inventory");
  return (
    inventory != null &&
    getRecipe(recipe).inputs.every(
      ({ type: tpe, count }) => (inventory.items[tpe]?.count ?? 0) >= count
    )
  );
};

/** Whether `processor` is a finished building, as against a pile or a site. */
export const isBuilding = (world: World, processor: EntityId): boolean => {
  const tpe = world.entities.optGet(processor, "type");
  return tpe != null && getDataConfig().processing.construction.has(tpe);
};

/** Whether `processor` is a site or building, not yet being taken apart. */
export const isDismantlable = (world: World, processor: EntityId): boolean => {
  const process = world.entities.optGet(processor, "process");
  return (
    process != null &&
    process.type !== "dismantling" &&
    (world.entities.optGet(processor, "result") != null ||
      isBuilding(world, processor))
  );
};

/**
 * Whether `processor` can be put to work. A site can't be until it holds what it
 * is built from, or has used it already.
 */
export const isWorkable = (world: World, processor: EntityId): boolean => {
  const process = world.entities.optGet(processor, "process");
  return (
    process != null &&
    (world.entities.optGet(processor, "result") == null ||
      process.type !== "queued" ||
      holdsMaterials(world, processor, process.recipe))
  );
};
