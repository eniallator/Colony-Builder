import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../config/index.ts";
import { itemTypes } from "../item/index.ts";
import { allEntityTypes } from "../world/index.ts";
import { encRecipeId, getRecipe, type RecipeId } from "./recipes.ts";

const { recipes, processors, construction } = defaultWorldConfig.processing;
const ids = recipes.map((_recipe, index) => index as RecipeId);
const unknown = recipes.length as RecipeId;

describe("the default recipes", () => {
  it.each(recipes)("have materials, and only real items", recipe => {
    const { inputs, outputs } = recipe;

    expect(inputs.length).toBeGreaterThan(0);
    for (const { type: itemType, count } of [...inputs, ...outputs]) {
      expect(itemTypes).toContain(itemType);
      expect(count).toBeGreaterThan(0);
    }
  });

  it("make something for a processor, and nothing for a building", () => {
    for (const { recipes: offered } of Object.values(processors)) {
      for (const id of offered) {
        expect(getRecipe(id).outputs.length).toBeGreaterThan(0);
      }
    }
    for (const { recipe } of Object.values(construction)) {
      expect(getRecipe(recipe).outputs).toEqual([]);
    }
  });
});

describe("encRecipeId", () => {
  it.each(ids)("accepts %s", id => {
    expect(encRecipeId.decode(encRecipeId.encode(id))).toBe(id);
  });

  it("rejects an id of no recipe", () => {
    expect(encRecipeId.guard(unknown)).toBe(false);
  });
});

describe("getRecipe", () => {
  it.each(ids)("gives the recipe at index %s", id => {
    expect(getRecipe(id)).toBe(recipes[id]);
  });

  it("throws for an id of no recipe", () => {
    expect(() => getRecipe(unknown)).toThrow();
  });
});

describe("the default processors", () => {
  it("only list recipes which exist, for types of entity", () => {
    for (const [type, { recipes: offered }] of Object.entries(processors)) {
      expect(allEntityTypes).toContain(type);
      for (const id of offered) expect(ids).toContain(id);
    }
  });
});
