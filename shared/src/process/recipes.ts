import {
  encArrayOf,
  encNonEmptyArray,
  encObjectOf,
  encOneOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encItem } from "../item/types.ts";
import type { EntityType } from "../world/index.ts";

const encRecipe = encObjectOf({
  inputs: encArrayOf(encItem),
  outputs: encNonEmptyArray(encItem),
});
export type Recipe = EncodableType<typeof encRecipe>;

/** Every recipe, under an id of its own which says nothing of what it makes. */
export const recipes = {
  chop_log: {
    inputs: [{ id: "log", count: 1 }],
    outputs: [{ id: "split_logs", count: 4 }],
  },
  spin_twine: {
    inputs: [{ id: "fibre", count: 5 }],
    outputs: [{ id: "twine", count: 1 }],
  },
  craft_mallet: {
    inputs: [
      { id: "split_logs", count: 1 },
      { id: "rock", count: 2 },
      { id: "twine", count: 2 },
    ],
    outputs: [{ id: "mallet", count: 1 }],
  },
} satisfies Record<string, Recipe>;

type RecipeKey = keyof typeof recipes;

export const recipeIds = Object.keys(recipes) as unknown as readonly [
  RecipeKey,
  ...RecipeKey[],
];

export const encRecipeId = encOneOf(recipeIds);
export type RecipeId = EncodableType<typeof encRecipeId>;

/** The recipes each type of processor can make. */
export const processorRecipes: Partial<Record<EntityType, Set<RecipeId>>> = {
  pile: new Set(["chop_log", "spin_twine", "craft_mallet"]),
};
