import {
  canWork,
  encBuildingType,
  getRecipe,
  holdsMaterials,
  isWorkable,
  progressOf,
  roomFor,
  takeFromInventory,
  type ActiveProcess,
  type DismantlingProcess,
  type EntityId,
  type WorkProcess,
} from "@little-foundry/shared";

import {
  finishDismantling,
  handleProcessAction,
  pacedBy,
  workDurationOf,
} from "../../process/index.ts";
import { approach } from "../helpers.ts";
import type { TaskRunner } from "../types.ts";

export const workProcessRunner: TaskRunner<WorkProcess> = {
  // Robots can't work a pile. What is to be done to the process may be what
  // makes it workable. Ending the work is never repeated.
  validate: ({ world, id, task, repeat }) =>
    !(repeat && task.action?.type === "end") &&
    (task.action != null || isWorkable(world, task.processor)) &&
    canWork(world, id, task.processor),

  run: ({ entity, task, world, time }) => {
    const { processor, action } = task;

    // The process changes only once the worker is there.
    if (action != null) {
      const position = world.entities.optGet(processor, "position");
      if (position == null) return { done: true };
      if (!approach(world, entity, position)) return { done: false };
      handleProcessAction(world, processor, action, time.now);
      // Ending it leaves the worker with nothing to carry on with.
      if (action.type === "end") return { done: true };
      delete task.action;
      // Marks the task list as changed, as the action is spent.
      world.entities.add(
        entity.id,
        "taskList",
        world.entities.get(entity.id, "taskList")
      );
    }

    const process = world.entities.optGet(processor, "process");
    const result = world.entities.optGet(processor, "result");
    const duration = workDurationOf(world, processor);
    if (duration == null || process == null) return { done: true };

    const inventory = world.entities.optGet(processor, "inventory");
    const isFull =
      inventory != null &&
      inventory.limits == null &&
      roomFor(inventory, world.entities.optGet(processor, "type")) <= 0;

    // With nothing to make yet, or no room for it, a building's worker waits, and
    // a pile's is done, as is one that was there to change it.
    if (
      process.type === "idle" ||
      (process.type !== "dismantling" && isFull) ||
      (process.type === "queued" &&
        !holdsMaterials(world, processor, process.recipe))
    ) {
      return {
        done:
          action != null ||
          !encBuildingType.guard(world.entities.optGet(processor, "type")),
      };
    }

    if (!approach(world, entity, world.entities.get(processor, "position"))) {
      return { done: false };
    }

    if (process.type === "dismantling" && progressOf(process, time.now) >= 1) {
      finishDismantling(world, processor, process, entity);
      return { done: true };
    }

    // The materials go into the work as it starts.
    let working: ActiveProcess | DismantlingProcess;
    if (process.type !== "queued") {
      working = process;
    } else {
      const inventory = world.entities.get(processor, "inventory");
      for (const { type, count } of getRecipe(process.recipe).inputs) {
        takeFromInventory(inventory, type, count);
      }
      // A site being built has all it needs, so takes no more.
      world.entities.add(
        processor,
        "inventory",
        result != null ? { items: inventory.items, types: [] } : inventory
      );
      working = { type: "crafting", recipe: process.recipe, progress: 0 };
    }

    // Joining the work changes its pace.
    const workers = working.pace?.workers ?? new Set<EntityId>();
    if (!workers.has(entity.id)) {
      world.entities.add(
        processor,
        "process",
        pacedBy(working, new Set([...workers, entity.id]), duration, time.now)
      );
    }
    return { done: false };
  },
};
