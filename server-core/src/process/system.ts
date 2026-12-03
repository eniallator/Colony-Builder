import { dropItem } from "@colony-builder/shared";

import type { ServerSystem } from "../system.ts";

/** Finishes each process whose work is done, putting what it makes in the world. */
export const processSystem: ServerSystem = ({ world }) => {
  for (const id of world.entities.query("process", "position")) {
    const process = world.entities.get(id, "process");
    if (process.progress < 1) continue;

    const position = world.entities.get(id, "position");
    for (const item of process.outputs) dropItem(item, position, world, id);
    world.entities.delete(id, "process");
  }
};
