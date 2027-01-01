import {
  dropInventory,
  getWorldConfig,
  moveItems,
  type DropInventory,
  type TransferInventory,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

import { approach, centreOf } from "../helpers.ts";
import type { TaskRunner } from "../types.ts";

export const dropInventoryRunner: TaskRunner<DropInventory> = {
  // A drop where the entity stands is a one-off.
  validate: ({ task, repeat }) => !repeat || task.target != null,

  run: ({ entity, task, world }) => {
    const { inventory } = entity;
    // Nothing to drop.
    if (inventory == null) return { done: true };

    const { target, items } = task;
    // A target is a tile, and everything lands around its middle.
    const spot = target != null ? centreOf(target) : entity.position;
    if (!approach(world, entity, spot)) return { done: false };

    dropInventory(inventory, spot, world, entity.id, items);
    return { done: true };
  },
};

export const transferInventoryRunner: TaskRunner<TransferInventory> = {
  // Players can be given items, but have none taken from them, and a player's
  // own transfer is a one-off. Nothing moves in or out of a readonly inventory.
  validate: ({ world, id, task, repeat }) => {
    const theirs = world.entities.optGet(task.targetId, "inventory");
    return (
      task.targetId !== id &&
      theirs != null &&
      theirs.readonly !== true &&
      !(
        task.direction === "take" &&
        world.entities.optGet(task.targetId, "type") === "player"
      ) &&
      !(repeat && world.entities.optGet(id, "type") === "player")
    );
  },

  run: ({ entity, task, world }) => {
    const { inventory } = entity;
    const theirs = world.entities.optGet(task.targetId, "inventory");
    const position = world.entities.optGet(task.targetId, "position");
    // Nowhere to hold items, or the target has gone.
    if (inventory == null || theirs == null || position == null) {
      return { done: true };
    }

    if (!approach(world, entity, position, getWorldConfig().placing.radius)) {
      return { done: false };
    }

    const [from, to, owner] =
      task.direction === "give"
        ? tuple(inventory, theirs, task.targetId)
        : tuple(theirs, inventory, entity.id);
    moveItems(from, to, task.items, world.entities.optGet(owner, "type"));
    world.entities.add(task.targetId, "inventory", theirs);
    return { done: true };
  },
};
