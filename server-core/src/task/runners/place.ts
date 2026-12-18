import {
  canAfford,
  getDataConfig,
  place,
  placementAt,
  type Place,
} from "@colony-builder/shared";

import { approach } from "../helpers.ts";
import type { TaskRunner } from "../types.ts";

export const placeRunner: TaskRunner<Place> = {
  // Placing uses up its spot.
  validate: ({ world, task, repeat }) =>
    !repeat && placementAt(world, task.kind, task.target, task.end) != null,

  run: ({ entity, task, world }) => {
    const { kind, target, end, facing } = task;
    const { inventory } = entity;
    const placement = placementAt(world, kind, target, end);
    // Without what it takes, or with the spot no longer allowing it.
    if (
      inventory == null ||
      placement == null ||
      !canAfford(inventory.items, placement.needs)
    ) {
      return { done: true };
    }

    // A run of belt is placed from where it starts.
    if (!approach(world, entity, target, getDataConfig().placing.radius)) {
      return { done: false };
    }

    // Unturned, things start at their top left and run right, so face that way.
    place(world, placement, facing ?? "right", inventory);
    return { done: true };
  },
};
