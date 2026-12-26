import {
  canAfford,
  getWorldConfig,
  place,
  placementAt,
  type Place,
} from "@colony-builder/shared";

import { approach } from "../helpers.ts";
import type { TaskRunner } from "../types.ts";

export const placeRunner: TaskRunner<Place> = {
  // Placing uses up its spot.
  validate: ({ world, task: { kind, target, end, facings }, repeat }) =>
    !repeat && placementAt(world, kind, target, end, facings) != null,

  run: ({ entity, task, world }) => {
    const { kind, target, end, facings } = task;
    const { inventory } = entity;
    const placement = placementAt(world, kind, target, end, facings);
    // Without what it takes, or with the spot no longer allowing it.
    if (
      inventory == null ||
      placement == null ||
      !canAfford(inventory.items, placement.needs)
    ) {
      return { done: true };
    }

    // A run of belt is placed from where it starts.
    if (!approach(world, entity, target, getWorldConfig().placing.radius)) {
      return { done: false };
    }

    place(world, placement, inventory);
    return { done: true };
  },
};
