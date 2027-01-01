import { typedKeys } from "niall-utils/data";
import { mapFilter, pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getWorldConfig } from "../config/index.ts";
import type { Pos } from "../geometry/pos.ts";
import { createItem } from "../world/entity/create/item.ts";
import type { EntityId, EntityType, World } from "../world/index.ts";
import type { Inventory, Item, ItemType } from "./types.ts";

export const addItemToInventory = (inventory: Inventory, item: Item) => {
  const { type, ...value } = item;
  const existing = inventory.items[type];

  if (existing != null) existing.count += item.count;
  else inventory.items[type] = value;
};

export const takeFromInventory = (
  inventory: Inventory,
  type: ItemType,
  count: number
): Item | null => {
  const held = inventory.items[type];
  if (held == null || count === 0) return null;

  const taken = { type, ...held, count: Math.min(held.count, count) };
  if (held.count > taken.count) held.count -= taken.count;
  else inventory.items[type] = undefined;
  return taken;
};

export const dropItem = (
  item: Item,
  position: Pos,
  world: World,
  droppedBy: EntityId
): void => {
  const { dropJitterRadius } = getWorldConfig().items;
  const dropPos = pipe(
    [Math.random(), Math.random()],
    vector.sub(0.5),
    vector.multiply(2 * dropJitterRadius),
    vector.add(position)
  );
  createItem(world, item, dropPos, droppedBy);
};

// Takes `items` out of `inventory`, up to the count of each, or else all of it.
export const takeItems = (
  inventory: Inventory,
  items: Pick<Item, "type" | "count">[] = typedKeys(inventory.items).map(
    type => ({ type, count: Infinity })
  )
): Item[] =>
  mapFilter(items, ({ type, count }) =>
    takeFromInventory(inventory, type, count)
  );

// How many items are held, of all types together.
export const heldIn = ({ items }: Inventory): number =>
  typedKeys(items).reduce((sum, type) => sum + (items[type]?.count ?? 0), 0);

// How many more total items an entity of type `owner` can hold.
export const roomFor = (
  inventory: Inventory,
  owner: EntityType | undefined
): number => {
  const { capacities } = getWorldConfig().entities;
  return (
    ((owner != null ? capacities[owner] : undefined) ?? Infinity) -
    heldIn(inventory)
  );
};

/**
 * Moves `items` from one inventory to another, up to the count of each, or else
 * all of it. What there is no room for stays where it was: limits of the
 * inventory's own decide that, or else those of its `owner`.
 */
export const moveItems = (
  from: Inventory,
  to: Inventory,
  items: Pick<Item, "type" | "count">[] = typedKeys(from.items).map(type => ({
    type,
    count: Infinity,
  })),
  owner?: EntityType
): Item[] =>
  mapFilter(items, ({ type, count }) => {
    const { limits } = to;
    const room =
      to.types?.includes(type) === false
        ? 0
        : limits != null
          ? (limits.maxPerItem.get(type) ?? Infinity) -
            (to.items[type]?.count ?? 0)
          : roomFor(to, owner);
    const moved = takeFromInventory(
      from,
      type,
      Math.max(0, Math.min(count, room))
    );
    if (moved != null) addItemToInventory(to, moved);
    return moved;
  });

export const dropInventory = (
  inventory: Inventory,
  position: Pos,
  world: World,
  droppedBy: EntityId,
  items?: Item[]
): void => {
  for (const item of takeItems(inventory, items)) {
    dropItem(item, position, world, droppedBy);
  }
};
