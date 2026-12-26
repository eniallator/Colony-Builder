import { tuple } from "niall-utils/core";
import { typedFromEntries, typedKeys, typedToEntries } from "niall-utils/data";

import type { Recipe, RecipeId } from "../process/recipes.ts";
import type { EntityType } from "../world/entity/types.ts";
import type { PlacementRule, WorldConfig } from "./types.ts";

type Processing = WorldConfig["processing"];

// The processing config as it is written, naming its recipes by key.
type ProcessingDefinition<K extends string> = {
  recipes: Record<K, Recipe>;
  processors: Partial<
    Record<EntityType, { duration: number; recipes: NoInfer<K>[] }>
  >;
  // Each building, by what it is built from.
  construction: Partial<
    Record<
      EntityType,
      { duration: number; inputs: Recipe["inputs"]; rules: PlacementRule[] }
    >
  >;
};

/**
 * Builds the processing config, replacing each recipe's key with its id. A
 * building's site works a recipe which takes what it is built from and makes
 * nothing, which is made here, after the others.
 */
export const createProcessingConfig = <K extends string>({
  recipes,
  processors,
  construction,
}: ProcessingDefinition<K>): Processing => {
  const keys = typedKeys(recipes);
  const idOf = (key: K) => keys.indexOf(key) as RecipeId;
  // A key which is there has a value.
  const buildings = typedToEntries(
    construction as Required<typeof construction>
  );

  return {
    recipes: [
      ...keys.map(key => recipes[key]),
      ...buildings.map(([, { inputs }]): Recipe => ({ inputs, outputs: [] })),
    ],
    processors: typedFromEntries(
      // A key which is there has a value.
      typedToEntries(processors as Required<typeof processors>).map(
        ([type, processor]) =>
          tuple(type, {
            ...processor,
            recipes: processor.recipes.map(idOf),
          })
      )
    ),
    construction: typedFromEntries(
      buildings.map(([type, { duration, rules }], i) =>
        tuple(type, {
          duration,
          rules,
          recipe: (keys.length + i) as RecipeId,
        })
      )
    ),
  };
};
