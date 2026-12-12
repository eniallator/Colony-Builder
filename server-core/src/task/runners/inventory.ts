import {
  dropInventory,
  getDataConfig,
  moveItems,
  type DropInventory,
  type TransferInventory,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

import { approach, centreOf } from "../helpers.ts";
import type { TaskRunner } from "../types.ts";

export const dropInventoryTask: TaskRunner<DropInventory> = ctx => {
  const { entity, task, world } = ctx;
  const { inventory } = entity;
  // Nothing to drop.
  if (inventory == null) return { done: true };

  const { target, items } = task;
  // A target is a tile, and everything lands around its middle.
  const spot = target != null ? centreOf(target) : entity.position;
  if (!approach(world, entity, spot)) return { done: false };

  dropInventory(inventory, spot, world, entity.id, items);
  return { done: true };
};

export const transferInventoryTask: TaskRunner<TransferInventory> = ctx => {
  const { entity, task, world } = ctx;
  const { inventory } = entity;
  const theirs = world.entities.optGet(task.targetId, "inventory");
  const position = world.entities.optGet(task.targetId, "position");
  // Nowhere to hold items, or the target has gone.
  if (inventory == null || theirs == null || position == null) {
    return { done: true };
  }

  if (!approach(world, entity, position, getDataConfig().placing.radius)) {
    return { done: false };
  }

  const [from, to] =
    task.direction === "give"
      ? tuple(inventory, theirs)
      : tuple(theirs, inventory);
  moveItems(from, to, task.items);
  world.entities.add(task.targetId, "inventory", theirs);
  return { done: true };
};
