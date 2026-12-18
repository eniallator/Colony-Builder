import {
  dropItem,
  getDataConfig,
  getRecipe,
  IDLE_PROCESS,
  isDismantlable,
  progressOf,
  type EntityId,
  type ProcessAction,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

/** Does `action` to the process of `processor`, if it can be done. */
export const handleProcessAction = (
  world: World,
  processor: EntityId,
  action: ProcessAction,
  now: number
): void => {
  const type = world.entities.optGet(processor, "type");
  const process = world.entities.optGet(processor, "process");
  if (type == null || process == null) return;
  const isSite = world.entities.optGet(processor, "result") != null;

  switch (action.type) {
    // Work under way, or being taken apart, can't be swapped for another
    // recipe.
    case "choose": {
      const { recipe } = action;
      if (
        process.type !== "active" &&
        process.type !== "dismantling" &&
        getDataConfig().processing.processors.get(type)?.recipes.has(recipe) ===
          true
      ) {
        world.entities.add(processor, "process", { type: "queued", recipe });
      }
      break;
    }

    // A dismantle called off puts back what was there, a site as far on as it
    // was left. What work was under way gives back its materials, on the ground.
    case "end": {
      if (process.type === "dismantling") {
        const { previous } = process;
        world.entities.add(
          processor,
          "process",
          isSite && previous.type === "active"
            ? { ...previous, progress: 1 - progressOf(process, now) }
            : previous
        );
        break;
      }

      // A site only has the one thing to do.
      if (process.type === "idle" || isSite) break;

      if (process.type === "active") {
        const position = world.entities.get(processor, "position");
        for (const item of getRecipe(process.recipe).inputs) {
          dropItem(item, position, world, processor);
        }
      }
      world.entities.add(processor, "process", IDLE_PROCESS);
      break;
    }

    case "dismantle": {
      if (process.type !== "dismantling" && isDismantlable(world, processor)) {
        // Work under way is put on hold where it is.
        const previous =
          process.type === "active"
            ? {
                ...process,
                progress: progressOf(process, now),
                pace: undefined,
              }
            : process;
        world.entities.add(processor, "process", {
          type: "dismantling",
          // A site is taken apart from as far as it was built, back to nothing.
          progress: isSite
            ? 1 - (previous.type === "active" ? previous.progress : 0)
            : 0,
          previous,
        });
      }
      break;
    }

    default:
      return checkExhausted(action);
  }
};
