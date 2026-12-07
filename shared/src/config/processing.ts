import { tuple } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";

import type { Recipe, RecipeId } from "../process/recipes.ts";
import type { EntityType } from "../world/entity/types.ts";
import type { DataConfig } from "./types.ts";

type Processing = DataConfig["processing"];

/** The processing config as it is written, naming its recipes by key. */
type ProcessingDefinition<K extends string> = Omit<
  Processing,
  "recipes" | "processors"
> & {
  recipes: Record<K, Recipe>;
  processors: Partial<Record<EntityType, NoInfer<K>[]>>;
};

/** Builds the processing config, replacing each recipe's key with its id. */
export const createProcessingConfig = <K extends string>({
  duration,
  recipes,
  processors,
}: ProcessingDefinition<K>): Processing => {
  const keys = typedKeys(recipes);
  const idOf = (key: K) => keys.indexOf(key) as RecipeId;

  return {
    duration,
    recipes: keys.map(key => recipes[key]),
    processors: new Map(
      typedKeys(processors).map(type =>
        tuple(type, new Set(processors[type]?.map(idOf)))
      )
    ),
  };
};
