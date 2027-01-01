import { isOneOf, type TypeFromGuard } from "deep-guards";

import { encBuildingType } from "../world/entity/buildings.ts";
import type { EntityId } from "../world/entity/types.ts";
import type { World } from "../world/index.ts";
import { getRecipe, type RecipeId } from "./recipes.ts";
import type { Process } from "./types.ts";

// Whether `processor` holds every material of `recipe`.
export const holdsMaterials = (
  world: World,
  processor: EntityId,
  recipe: RecipeId
): boolean => {
  const inventory = world.entities.optGet(processor, "inventory");
  return (
    inventory != null &&
    getRecipe(recipe).inputs.every(
      ({ type, count }) => (inventory.items[type]?.count ?? 0) >= count
    )
  );
};

const isActiveType = isOneOf("crafting", "farming");

// Work under way, of either kind.
export type ActiveProcess = Extract<
  Process,
  { type: TypeFromGuard<typeof isActiveType> }
>;

export const isActiveProcess = (
  process: Process | undefined
): process is ActiveProcess => isActiveType(process?.type);

const isRecipeType = isOneOf("queued", "crafting");

// A recipe's work, wanted or under way.
export type RecipeProcess = Extract<
  Process,
  { type: TypeFromGuard<typeof isRecipeType> }
>;

export const isRecipeProcess = (process: Process): process is RecipeProcess =>
  isRecipeType(process.type);

/**
 * How much of the work of `process` is done at `now`, in server time, from 0
 * to 1. Work no one is doing is as far on as it was left.
 */
export const progressOf = (process: Process, now: number): number => {
  if (process.type === "idle" || process.type === "queued") return 0;
  const { progress, pace } = process;
  if (pace == null) return progress;
  if (now >= pace.endsAt) return 1;
  const elapsed = Math.max(0, now - pace.at);
  return progress + (elapsed / (pace.endsAt - pace.at)) * (1 - progress);
};

// Whether `processor` is a site or building, not yet being taken apart.
export const isDismantlable = (world: World, processor: EntityId): boolean => {
  const process = world.entities.optGet(processor, "process");
  return (
    process != null &&
    process.type !== "dismantling" &&
    (world.entities.optGet(processor, "result") != null ||
      encBuildingType.guard(world.entities.optGet(processor, "type")))
  );
};

/**
 * Whether `processor` can be put to work. A site can't be until it holds what it
 * is built from, or has used it already.
 */
export const isWorkable = (world: World, processor: EntityId): boolean => {
  const process = world.entities.optGet(processor, "process");
  return (
    process != null &&
    (world.entities.optGet(processor, "result") == null ||
      process.type !== "queued" ||
      holdsMaterials(world, processor, process.recipe))
  );
};

// Whether `worker` is of a kind which can work `processor`: not a robot a pile.
export const canWork = (
  world: World,
  worker: EntityId,
  processor: EntityId
): boolean =>
  world.entities.optGet(worker, "type") !== "robot" ||
  world.entities.optGet(processor, "type") !== "pile";
