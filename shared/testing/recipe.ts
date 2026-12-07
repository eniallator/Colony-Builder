import { raise } from "niall-utils/core";

import { getDataConfig } from "#src/config/holder";
import type { RecipeId } from "#src/process/recipes";

/** The id of a recipe which takes materials and satisfies `matches`. */
export const findRecipeId = (
  matches: (id: RecipeId) => boolean = () => true
): RecipeId => {
  const index = getDataConfig().processing.recipes.findIndex(
    ({ inputs }, id) => inputs.length > 0 && matches(id as RecipeId)
  );
  return index >= 0
    ? (index as RecipeId)
    : raise(new Error("No recipe matches"));
};
