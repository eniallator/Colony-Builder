import { raise, type Tagged } from "niall-utils/core";

import { encWithConfig } from "../config/encoding.ts";
import { getDataConfig } from "../config/holder.ts";
import {
  encArrayOf,
  encNumber,
  encObjectOf,
  encTagged,
  type EncodableType,
} from "../encoding/index.ts";
import { encItem } from "../item/types.ts";

export const encRecipe = encObjectOf({
  inputs: encArrayOf(encItem),
  /** None, for one which builds something. */
  outputs: encArrayOf(encItem),
});
export type Recipe = EncodableType<typeof encRecipe>;

/** A recipe's index among the config's recipes. */
export type RecipeId = Tagged<number, "RecipeId">;

/** A recipe id within the config, where the recipes aren't yet known. */
export const encConfigRecipeId = encTagged<RecipeId>(encNumber("u32"));

export const encRecipeId = encWithConfig(({ processing }) =>
  encTagged<RecipeId>(encNumber("uChoose", processing.recipes.length - 1))
);

/** The recipe of `id`. It throws if the config in force has none. */
export const getRecipe = (id: RecipeId): Recipe =>
  getDataConfig().processing.recipes[id] ?? raise(new Error(`No recipe ${id}`));
