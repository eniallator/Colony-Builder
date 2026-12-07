import { typedKeys, typedToEntries } from "niall-utils/data";
import { mapFilter } from "niall-utils/functional";
import { Vector } from "vectyped";

import { createItem, type EntityId, type World } from "../world/index.ts";
import type { Inventory, Item, ItemType } from "./types.ts";

export const addItemToInventory = (inventory: Inventory, item: Item) => {
  const { type: tpe, ...value } = item;
  const existing = inventory.items[tpe];

  if (existing != null) existing.count += item.count;
  else inventory.items[tpe] = value;
};

export const mergeInventories = (
  from: Inventory,
  to: Inventory
): Inventory | null => {
  for (const [tpe, value] of typedToEntries(from.items)) {
    if (value != null) addItemToInventory(to, { type: tpe, ...value });
  }

  return null;
};

export const takeFromInventory = (
  inventory: Inventory,
  tpe: ItemType,
  count: number
): Item | null => {
  const held = inventory.items[tpe];
  if (held == null || count === 0) return null;

  const taken = { type: tpe, ...held, count: Math.min(held.count, count) };
  if (held.count > taken.count) held.count -= taken.count;
  else inventory.items[tpe] = undefined;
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
  items: Pick<Item, "type" | "count">[] = typedKeys(inventory.items).map(
    tpe => ({ type: tpe, count: Infinity })
  )
): Item[] =>
  mapFilter(items, ({ type: tpe, count }) =>
    takeFromInventory(inventory, tpe, count)
  );

/**
 * Moves `items` from one inventory to another, up to the count of each, or else
 * all of it. What the limits leave no room for stays where it was.
 */
export const moveItems = (
  from: Inventory,
  to: Inventory,
  items: Pick<Item, "type" | "count">[] = typedKeys(from.items).map(tpe => ({
    type: tpe,
    count: Infinity,
  }))
): Item[] =>
  mapFilter(items, ({ type: tpe, count }) => {
    const room =
      to.types?.includes(tpe) === false
        ? 0
        : (to.max?.get(tpe) ?? Infinity) - (to.items[tpe]?.count ?? 0);
    const moved = takeFromInventory(
      from,
      tpe,
      Math.max(0, Math.min(count, room))
    );
    if (moved != null) addItemToInventory(to, moved);
    return moved;
  });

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
