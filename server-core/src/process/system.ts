import {
  cropTypes,
  dropInventory,
  getDataConfig,
  getRecipe,
  IDLE_PROCESS,
  isActiveProcess,
  moveItems,
  outsideOf,
  portsOfEntity,
  progressOf,
  TILE_BOUNDS,
} from "@colony-builder/shared";
import { typedKeys } from "niall-utils/data";
import { mapFilter } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { ServerSystem } from "../system/types.ts";
import { tendField } from "./farm.ts";
import { pacedBy, workDurationOf } from "./pace.ts";
import { yieldItems } from "./yield.ts";

/**
 * Finishes each process whose work is done. A site becomes what it was building,
 * with nothing to make yet. Otherwise what is made goes into a building, or else
 * on the ground, and it stays queued, to be made again.
 */
export const processSystem: ServerSystem = ({ world, time }) => {
  const { radius } = getDataConfig().tasks;
  for (const id of world.entities.query("process", "position")) {
    let process = world.entities.get(id, "process");
    if (!isActiveProcess(process) && process.type !== "dismantling") continue;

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

    if (!isActiveProcess(process) || progressOf(process, time.now) < 1) {
      continue;
    }

    const result = world.entities.optGet(id, "result");
    if (result != null) {
      world.entities.add(id, "type", result.type);
      world.entities.delete(id, "result");
      world.entities.add(id, "process", IDLE_PROCESS);
      // The site's limits give way to the building's.
      const { items } = world.entities.get(id, "inventory");
      world.entities.add(id, "inventory", {
        items,
        limits: {
          type: "total",
          total: getDataConfig().items.buildingCapacity,
        },
      });
      continue;
    }

    const made =
      process.type === "farming"
        ? tendField(world, id, process.crop, time.now)
        : getRecipe(process.recipe).outputs;
    yieldItems(world, id, made);
    // Ready to be worked again.
    world.entities.add(
      id,
      "process",
      process.type === "farming"
        ? { type: "farming", crop: process.crop, progress: 0 }
        : { type: "queued", recipe: process.recipe }
    );
  }
};

/**
 * Puts what a building has made out of its output port, a type at a time, while
 * no item lies there. What its recipe takes in stays.
 */
export const outputSystem: ServerSystem = ({ world }) => {
  const { drops, processing } = getDataConfig();

  for (const id of world.entities.query("ports", "process", "inventory")) {
    const output = portsOfEntity(world, id).find(
      port => port.kind === "output"
    );
    if (output == null) continue;

    const at = outsideOf(output);
    const isBlocked = world.lookup
      .overlapping(at, TILE_BOUNDS)
      .some(
        occupant =>
          occupant.domain === "entity" &&
          world.entities.optGet(occupant.id, "type") === "item"
      );
    if (isBlocked) continue;

    const type = world.entities.get(id, "type");
    const process = world.entities.get(id, "process");
    const taken = new Set(
      process.type === "queued" || process.type === "crafting"
        ? getRecipe(process.recipe).inputs.map(input => input.type)
        : []
    );
    const made = [
      ...[...(processing.processors.get(type)?.recipes ?? [])].flatMap(recipe =>
        getRecipe(recipe).outputs.map(item => item.type)
      ),
      ...(type === "farm"
        ? mapFilter(cropTypes, crop => drops.structures.get(crop)?.type)
        : []),
    ];
    const inventory = world.entities.get(id, "inventory");
    const next = made.find(
      item => !taken.has(item) && inventory.items[item] != null
    );
    if (next == null) continue;

    dropInventory(inventory, at, world, id, [{ type: next, count: Infinity }]);
    world.entities.add(id, "inventory", inventory);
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
    // Only a recipe takes anything in.
    if (process.type !== "queued" && process.type !== "crafting") continue;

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
