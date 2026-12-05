import {
  getDataConfig,
  type EntityId,
  type RecipeId,
  type World,
} from "@colony-builder/shared";

/** Whether `processor` holds every material of `recipe`. */
export const holdsMaterials = (
  world: World,
  processor: EntityId,
  recipe: RecipeId
): boolean => {
  const inventory = world.entities.optGet(processor, "inventory");
  return (
    inventory != null &&
    getDataConfig().processing.recipes[recipe].inputs.every(
      ({ id, count }) => (inventory[id]?.count ?? 0) >= count
    )
  );
};
