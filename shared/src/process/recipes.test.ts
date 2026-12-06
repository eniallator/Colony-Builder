import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../config/index.ts";
import { itemTypes } from "../item/index.ts";
import { allEntityTypes } from "../world/index.ts";
import { encRecipeId, recipeIds } from "./recipes.ts";

const { recipes, processors } = defaultDataConfig.processing;

describe("the default recipes", () => {
  it.each(recipeIds)("%s has materials and a result of real items", id => {
    const { inputs, outputs } = recipes[id];

    expect(inputs.length).toBeGreaterThan(0);
    expect(outputs.length).toBeGreaterThan(0);
    for (const { type: itemType, count } of [...inputs, ...outputs]) {
      expect(itemTypes).toContain(itemType);
      expect(count).toBeGreaterThan(0);
    }
  });
});

describe("encRecipeId", () => {
  it.each(recipeIds)("accepts %s", id => {
    expect(encRecipeId.decode(encRecipeId.encode(id))).toBe(id);
  });

  it("rejects an id of no recipe", () => {
    expect(encRecipeId.guard("not_a_recipe")).toBe(false);
  });
});

describe("the default processors", () => {
  it("only list recipes which exist, for types of entity", () => {
    for (const [type, ids] of processors) {
      expect(allEntityTypes).toContain(type);
      for (const id of ids) expect(recipeIds).toContain(id);
    }
  });
});
