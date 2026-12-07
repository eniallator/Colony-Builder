import { dropItem, getRecipe } from "@colony-builder/shared";

import type { ServerSystem } from "../system.ts";

/**
 * Finishes each process whose work is done. A site becomes what it was building.
 * Otherwise what the recipe makes is put in the world, and it stays queued, to
 * be made again.
 */
export const processSystem: ServerSystem = ({ world }) => {
  for (const id of world.entities.query("process", "position")) {
    const process = world.entities.get(id, "process");
    if (process.type !== "active" || process.progress < 1) continue;

    const result = world.entities.optGet(id, "result");
    if (result != null) {
      world.entities.add(id, "type", result.type);
      world.entities.add(id, "facing", result.facing);
      world.entities.delete(id, "result");
      world.entities.delete(id, "process");
      // The limits were the site's.
      const { items } = world.entities.get(id, "inventory");
      world.entities.add(id, "inventory", { items });
      continue;
    }

    const position = world.entities.get(id, "position");
    for (const item of getRecipe(process.recipe).outputs) {
      dropItem(item, position, world, id);
    }
    world.entities.add(id, "process", {
      type: "queued",
      recipe: process.recipe,
    });
  }
};
