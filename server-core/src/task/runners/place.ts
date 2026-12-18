import {
  buildableAt,
  getDataConfig,
  materialsOf,
  place,
  placeableAt,
  placeBuilding,
  takeFromInventory,
  type PlaceBuilding,
  type PlaceItem,
} from "@colony-builder/shared";

import { approach } from "../helpers.ts";
import type { TaskRunner } from "../types.ts";

export const placeItemRunner: TaskRunner<PlaceItem> = {
  // Placing uses up its spot.
  validate: ({ world, task, repeat }) =>
    !repeat && placeableAt(world, task.itemType, task.target) != null,

  run: ({ entity, task, world }) => {
    const { itemType, target } = task;
    const { inventory } = entity;
    const held = inventory?.items[itemType];
    const placeable = placeableAt(world, itemType, target);
    // Not enough left to place, or the spot no longer allows it.
    if (
      inventory == null ||
      held == null ||
      placeable == null ||
      held.count < placeable.cost
    ) {
      return { done: true };
    }

    if (!approach(world, entity, target, getDataConfig().placing.radius)) {
      return { done: false };
    }

    takeFromInventory(inventory, itemType, placeable.cost);
    // Unturned, things start at their top left and run right, so face that way.
    place(world, placeable, target, task.facing ?? "right");
    return { done: true };
  },
};

export const placeBuildingRunner: TaskRunner<PlaceBuilding> = {
  // Placing uses up its spot.
  validate: ({ world, task, repeat }) =>
    !repeat && buildableAt(world, task.building, task.target),

  run: ({ entity, task, world }) => {
    const { building, target } = task;
    const { inventory } = entity;
    // Without the tool or the materials, or with the spot no longer allowing it.
    if (
      inventory == null ||
      (inventory.items[getDataConfig().placing.tool]?.count ?? 0) < 1 ||
      materialsOf(building).some(
        ({ type, count }) => (inventory.items[type]?.count ?? 0) < count
      ) ||
      !buildableAt(world, building, target)
    ) {
      return { done: true };
    }

    if (!approach(world, entity, target, getDataConfig().placing.radius)) {
      return { done: false };
    }

    placeBuilding(world, building, target, task.facing ?? "right", inventory);
    return { done: true };
  },
};
