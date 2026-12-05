import { tuple } from "niall-utils/core";

import {
  encArrayOf,
  encNonEmptyArray,
  encObjectOf,
  encOneOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encItem } from "../item/types.ts";

export const encRecipe = encObjectOf({
  inputs: encArrayOf(encItem),
  outputs: encNonEmptyArray(encItem),
});
export type Recipe = EncodableType<typeof encRecipe>;

/** Every recipe's id, which says nothing of what it makes. */
export const recipeIds = tuple("chop_log", "spin_twine", "craft_mallet");

export const encRecipeId = encOneOf(recipeIds);
export type RecipeId = EncodableType<typeof encRecipeId>;
