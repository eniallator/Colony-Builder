import { tuple } from "niall-utils/core";
import { typedKeys, typedToEntries } from "niall-utils/data";

import type { Recipe, RecipeId } from "../process/recipes.ts";
import type { EntityType } from "../world/entity/types.ts";
import type { DataConfig } from "./types.ts";

type Processing = DataConfig["processing"];

/** The processing config as it is written, naming its recipes by key. */
type ProcessingDefinition<K extends string> = {
  recipes: Record<K, Recipe>;
  processors: Partial<
    Record<EntityType, { duration: number; recipes: NoInfer<K>[] }>
  >;
  construction: Partial<
    Record<EntityType, { duration: number; recipe: NoInfer<K> }>
  >;
};

/** Builds the processing config, replacing each recipe's key with its id. */
export const createProcessingConfig = <K extends string>({
  recipes,
  processors,
  construction,
}: ProcessingDefinition<K>): Processing => {
  const keys = typedKeys(recipes);
  const idOf = (key: K) => keys.indexOf(key) as RecipeId;

  return {
    recipes: keys.map(key => recipes[key]),
    processors: new Map(
      // A key which is there has a value.
      typedToEntries(processors as Required<typeof processors>).map(
        ([type, processor]) =>
          tuple(type, {
            ...processor,
            recipes: new Set(processor.recipes.map(idOf)),
          })
      )
    ),
    construction: new Map(
      typedToEntries(construction as Required<typeof construction>).map(
        ([type, site]) => tuple(type, { ...site, recipe: idOf(site.recipe) })
      )
    ),
  };
};
