import {
  addItemToInventory,
  dropItem,
  encBuildingType,
  type EntityId,
  type Item,
  type World,
} from "@colony-builder/shared";

// Gives `items` out from `processor`: into a building, or else onto the ground.
export const yieldItems = (
  world: World,
  processor: EntityId,
  items: readonly Item[]
): void => {
  if (encBuildingType.guard(world.entities.optGet(processor, "type"))) {
    const inventory = world.entities.get(processor, "inventory");
    for (const item of items) addItemToInventory(inventory, item);
    world.entities.add(processor, "inventory", inventory);
  } else {
    const position = world.entities.get(processor, "position");
    for (const item of items) dropItem(item, position, world, processor);
  }
};
