import {
  dropItem,
  getDataConfig,
  getRecipe,
  IDLE_PROCESS,
  moveItems,
  outsideOf,
  portsOfEntity,
  progressOf,
  TILE_BOUNDS,
} from "@colony-builder/shared";
import { typedKeys } from "niall-utils/data";
import { vector } from "vectyped/functional";

import type { ServerSystem } from "../system/types.ts";
import { pacedBy, workDurationOf } from "./pace.ts";

/**
 * Finishes each process whose work is done. A site becomes what it was building,
 * with nothing to make yet. Otherwise what the recipe makes is put in the world,
 * outside the output port of a building, and it stays queued, to be made again.
 */
export const processSystem: ServerSystem = ({ world, time }) => {
  const { radius } = getDataConfig().tasks;
  for (const id of world.entities.query("process", "position")) {
    let process = world.entities.get(id, "process");
    if (process.type !== "active" && process.type !== "dismantling") continue;

    // Those who have gone from the work, or on to other tasks, leave it.
    const { workers } = process.pace ?? {};
    const duration = workDurationOf(world, id);
    if (workers != null && duration != null) {
      const at = world.entities.get(id, "position");
      const staying = new Set(
        [...workers].filter(worker => {
          const taskList = world.entities.optGet(worker, "taskList");
          const position = world.entities.optGet(worker, "position");
          const [first] = taskList?.tasks.values() ?? [];
          return (
            taskList?.mode !== "rest" &&
            first?.type === "workProcess" &&
            first.processor === id &&
            position != null &&
            vector.sqrDistTo(position, at) <= radius ** 2
          );
        })
      );
      if (staying.size < workers.size) {
        process = pacedBy(process, staying, duration, time.now);
        world.entities.add(id, "process", process);
      }
    }

    if (process.type !== "active" || progressOf(process, time.now) < 1) {
      continue;
    }

    const result = world.entities.optGet(id, "result");
    if (result != null) {
      world.entities.add(id, "type", result.type);
      world.entities.delete(id, "result");
      world.entities.add(id, "process", IDLE_PROCESS);
      // The limits were the site's.
      const { items } = world.entities.get(id, "inventory");
      world.entities.add(id, "inventory", { items });
      continue;
    }

    const output = portsOfEntity(world, id).find(
      port => port.kind === "output"
    );
    const dropAt =
      output != null ? outsideOf(output) : world.entities.get(id, "position");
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
 * Takes what a belt has brought to an input port of a building into it, as far
 * as its recipe needs for a few runs. The rest waits at the port.
 */
export const portSystem: ServerSystem = ({ world }) => {
  const { portRuns } = getDataConfig().conveyor;

  for (const id of world.entities.query("process", "inventory")) {
    const process = world.entities.get(id, "process");
    if (process.type === "idle" || process.type === "dismantling") continue;

    const { inputs } = getRecipe(process.recipe);
    const inventory = world.entities.get(id, "inventory");
    const ports = portsOfEntity(world, id).filter(
      port => port.kind === "input"
    );

    for (const { inside } of ports) {
      for (const occupant of world.lookup.overlapping(inside, TILE_BOUNDS)) {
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
          inputs.map(({ type, count }) => ({
            type: type,
            count: count * portRuns - (inventory.items[type]?.count ?? 0),
          }))
        );
        if (moved.length === 0) continue;

        world.entities.add(id, "inventory", inventory);
        if (
          typedKeys(carried.items).every(type => carried.items[type] == null)
        ) {
          world.entities.despawn(occupant.id);
        } else {
          world.entities.add(occupant.id, "inventory", carried);
        }
      }
    }
  }
};
