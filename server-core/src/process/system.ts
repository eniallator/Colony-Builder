import {
  dropItem,
  getDataConfig,
  getRecipe,
  IDLE_PROCESS,
  isBuilding,
  moveItems,
  portsOf,
  TILE_BOUNDS,
} from "@colony-builder/shared";
import { typedKeys } from "niall-utils/data";

import type { ServerSystem } from "../system.ts";

/**
 * Finishes each process whose work is done. A site becomes what it was building,
 * with nothing to make yet. Otherwise what the recipe makes is put in the world,
 * outside the output port of a building, and it stays queued, to be made again.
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
      world.entities.add(id, "process", IDLE_PROCESS);
      // The limits were the site's.
      const { items } = world.entities.get(id, "inventory");
      world.entities.add(id, "inventory", { items });
      continue;
    }

    const position = world.entities.get(id, "position");
    const bounds = world.entities.optGet(id, "bounds");
    const facing = world.entities.optGet(id, "facing");
    const dropAt =
      bounds != null && facing != null && isBuilding(world, id)
        ? portsOf(position, bounds, facing).output
        : position;
    for (const item of getRecipe(process.recipe).outputs) {
      dropItem(item, dropAt, world, id);
    }
    world.entities.add(id, "process", {
      type: "queued",
      recipe: process.recipe,
    });
  }
};

/**
 * Takes what a belt has brought to a building's input port into the building,
 * as far as its recipe needs for a few runs. The rest waits at the port.
 */
export const portSystem: ServerSystem = ({ world }) => {
  const { portRuns } = getDataConfig().conveyor;

  for (const id of world.entities.query("process", "facing", "bounds")) {
    const process = world.entities.get(id, "process");
    if (process.type === "idle" || !isBuilding(world, id)) continue;

    const { inputs } = getRecipe(process.recipe);
    const inventory = world.entities.get(id, "inventory");
    const { input } = portsOf(
      world.entities.get(id, "position"),
      world.entities.get(id, "bounds"),
      world.entities.get(id, "facing")
    );

    for (const occupant of world.lookup.overlapping(input, TILE_BOUNDS)) {
      if (
        occupant.domain !== "entity" ||
        world.entities.optGet(occupant.id, "conveyable") == null
      ) {
        continue;
      }

      const carried = world.entities.get(occupant.id, "inventory");
      const moved = moveItems(
        carried,
        inventory,
        inputs.map(({ type: tpe, count }) => ({
          type: tpe,
          count: count * portRuns - (inventory.items[tpe]?.count ?? 0),
        }))
      );
      if (moved.length === 0) continue;

      world.entities.add(id, "inventory", inventory);
      if (typedKeys(carried.items).every(tpe => carried.items[tpe] == null)) {
        world.entities.despawn(occupant.id);
      } else {
        world.entities.add(occupant.id, "inventory", carried);
      }
    }
  }
};
