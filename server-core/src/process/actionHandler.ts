import {
  dropItem,
  getDataConfig,
  getRecipe,
  IDLE_PROCESS,
  isDismantlable,
  type EntityId,
  type ProcessAction,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

/** Does `action` to the process of `processor`, if it can be done. */
export const handleProcessAction = (
  world: World,
  processor: EntityId,
  action: ProcessAction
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

    // A dismantle called off puts back what was there. What work was under way
    // gives back its materials, on the ground.
    case "end": {
      if (process.type === "dismantling") {
        world.entities.add(processor, "process", process.previous);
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
        world.entities.add(processor, "process", {
          type: "dismantling",
          progress: 0,
          previous: process,
        });
      }
      break;
    }

    default:
      return checkExhausted(action);
  }
};
