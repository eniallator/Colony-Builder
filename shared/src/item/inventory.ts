import { typedKeys, typedToEntries } from "niall-utils/data";
import { mapFilter } from "niall-utils/functional";
import { Vector } from "vectyped";

import { createItem, type EntityId, type World } from "../world/index.ts";
import type { Inventory, Item, ItemType } from "./types.ts";

export const addItemToInventory = (inventory: Inventory, item: Item) => {
  const { type: tpe, ...value } = item;
  const existing = inventory[tpe];

  if (existing != null) existing.count += item.count;
  else inventory[tpe] = value;
};

export const mergeInventories = (
  from: Inventory,
  to: Inventory
): Inventory | null => {
  for (const [tpe, value] of typedToEntries(from)) {
    if (value != null) addItemToInventory(to, { type: tpe, ...value });
  }

  return null;
};

export const takeFromInventory = (
  inventory: Inventory,
  tpe: ItemType,
  count: number
): Item | null => {
  const held = inventory[tpe];
  if (held == null || count === 0) return null;

  const taken = { type: tpe, ...held, count: Math.min(held.count, count) };
  if (held.count > taken.count) held.count -= taken.count;
  else inventory[tpe] = undefined;
  return taken;
};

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

/** Takes `items` out of `inventory`, up to the count of each, or else all of it. */
export const takeItems = (
  inventory: Inventory,
  items: Pick<Item, "type" | "count">[] = typedKeys(inventory).map(tpe => ({
    type: tpe,
    count: Infinity,
  }))
): Item[] =>
  mapFilter(items, ({ type: tpe, count }) =>
    takeFromInventory(inventory, tpe, count)
  );

export const dropInventory = (
  inventory: Inventory,
  position: Vector<2>,
  world: World,
  droppedBy: EntityId,
  items?: Item[]
): void => {
  for (const item of takeItems(inventory, items)) {
    dropItem(item, position, world, droppedBy);
  }
};
