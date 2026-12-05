import { dropItem, getDataConfig } from "@colony-builder/shared";

import type { ServerSystem } from "../system.ts";

/**
 * Finishes each process whose work is done, putting what it makes in the world.
 * The recipe stays queued, to be made again.
 */
export const processSystem: ServerSystem = ({ world }) => {
  const { recipes } = getDataConfig().processing;
  for (const id of world.entities.query("process", "position")) {
    const process = world.entities.get(id, "process");
    if (process.type !== "active" || process.progress < 1) continue;

    const position = world.entities.get(id, "position");
    for (const item of recipes[process.recipe].outputs) {
      dropItem(item, position, world, id);
    }
    world.entities.add(id, "process", {
      type: "queued",
      recipe: process.recipe,
    });
  }
};
