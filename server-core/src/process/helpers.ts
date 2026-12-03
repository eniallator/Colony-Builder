import {
  dropItem,
  takeFromInventory,
  type EntityId,
  type Item,
  type World,
} from "@colony-builder/shared";

/**
 * Starts a process on `processor`, moving `inputs` out of its inventory into
 * the process. Does nothing, returning `false`, if it is already processing or
 * doesn't hold all of them.
 */
export const startProcess = (
  world: World,
  processor: EntityId,
  inputs: Item[],
  outputs: Item[]
): boolean => {
  const inventory = world.entities.optGet(processor, "inventory");
  if (
    inventory == null ||
    world.entities.optGet(processor, "process") != null ||
    !inputs.every(({ id, count }) => (inventory[id]?.count ?? 0) >= count)
  ) {
    return false;
  }

  for (const { id, count } of inputs) takeFromInventory(inventory, id, count);
  world.entities.add(processor, "inventory", inventory);
  world.entities.add(processor, "process", { inputs, outputs, progress: 0 });
  return true;
};

/** Ends the process on `processor`, dropping the items it held into the world. */
export const cancelProcess = (world: World, processor: EntityId): void => {
  const process = world.entities.optGet(processor, "process");
  if (process == null) return;

  const position = world.entities.get(processor, "position");
  for (const item of process.inputs) {
    dropItem(item, position, world, processor);
  }
  world.entities.delete(processor, "process");
};
