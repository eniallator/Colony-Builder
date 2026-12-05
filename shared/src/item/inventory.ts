import { typedToEntries } from "niall-utils/data";
import { Vector } from "vectyped";

import { createItem, type EntityId, type World } from "../world/index.ts";
import type { Inventory, Item, ItemId } from "./types.ts";

export const addItemToInventory = (inventory: Inventory, item: Item) => {
  const { id, ...value } = item;
  const existing = inventory[id];

  if (existing != null) existing.count += item.count;
  else inventory[id] = value;
};

export const mergeInventories = (
  from: Inventory,
  to: Inventory
): Inventory | null => {
  for (const [id, value] of typedToEntries(from)) {
    if (value != null) addItemToInventory(to, { id, ...value });
  }

  return null;
};

/**
 * Takes up to `count` of an item out of `inventory`, returning what was taken,
 * or `null` if none is held.
 */
export const takeFromInventory = (
  inventory: Inventory,
  id: ItemId,
  count: number
): Item | null => {
  const held = inventory[id];
  if (held == null) return null;

  const taken = { id, ...held, count: Math.min(held.count, count) };
  if (held.count > taken.count) held.count -= taken.count;
  else inventory[id] = undefined;
  return taken;
};

/** Drops `item` on the ground, scattered a little from `position`. */
export const dropItem = (
  item: Item,
  position: Vector<2>,
  world: World,
  droppedBy: EntityId,
  jitterRadius: number = 0.4
): void => {
  const dropPos = Vector.create(Math.random(), Math.random())
    .sub(0.5)
    .multiply(2 * jitterRadius)
    .add(position);
  createItem(world, item, dropPos, droppedBy);
};

export const dropInventory = (
  inventory: Inventory,
  position: Vector<2>,
  world: World,
  droppedBy: EntityId
): void => {
  for (const [id, value] of typedToEntries(inventory)) {
    if (value != null) {
      dropItem({ id, ...value }, position, world, droppedBy);
      inventory[id] = undefined;
    }
  }
};
