import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { findRecipeId } from "../../testing/recipe.ts";
import { unsafeEntityId } from "../world/entity/types.ts";
import { createPile, createSite, World } from "../world/index.ts";
import { holdsMaterials, isWorkable } from "./helpers.ts";
import { getRecipe } from "./recipes.ts";

const recipeId = findRecipeId();
const { type: itemType, count } =
  getRecipe(recipeId).inputs[0] ??
  raise(new Error("A recipe has no materials"));

// A pile holding `held` of the recipe's first material.
const pileHolding = (held: number) => {
  const world = new World();
  const pile = createPile(world, Vector.zero(2));
  world.entities.add(pile, "inventory", {
    items: held > 0 ? { [itemType]: { count: held } } : {},
  });
  return { world, pile };
};

describe("holdsMaterials", () => {
  it("holds them when it has exactly the amounts", () => {
    const { world, pile } = pileHolding(count);

    expect(holdsMaterials(world, pile, recipeId)).toBe(true);
  });

  it("holds them when it has more than the amounts", () => {
    const { world, pile } = pileHolding(count + 1);

    expect(holdsMaterials(world, pile, recipeId)).toBe(true);
  });

  it("doesn't when it has too little of one", () => {
    const { world, pile } = pileHolding(count - 1);

    expect(holdsMaterials(world, pile, recipeId)).toBe(false);
  });

  it("doesn't when it has none of one", () => {
    const { world, pile } = pileHolding(0);

    expect(holdsMaterials(world, pile, recipeId)).toBe(false);
  });

  it("doesn't on an entity with no inventory", () => {
    const world = new World();

    expect(holdsMaterials(world, unsafeEntityId(99), recipeId)).toBe(false);
  });
});

describe("isWorkable", () => {
  const siteIn = (world: World) => {
    const site = createSite(world, Vector.zero(2), {
      type: "carpenter",
      facing: "right",
    });
    const process = world.entities.get(site, "process");
    const recipe =
      process.type === "queued"
        ? process.recipe
        : raise(new Error("A site has nothing to make"));
    return { site, recipe };
  };

  it("works a processor which isn't a site, whatever it holds", () => {
    const { world, pile } = pileHolding(0);

    expect(isWorkable(world, pile)).toBe(true);
  });

  it("works nothing without a process", () => {
    expect(isWorkable(new World(), unsafeEntityId(99))).toBe(false);
  });

  it("works a site once it holds what it is built from", () => {
    const world = new World();
    const { site, recipe } = siteIn(world);

    expect(isWorkable(world, site)).toBe(false);

    world.entities.add(site, "inventory", {
      items: Object.fromEntries(
        getRecipe(recipe).inputs.map(input => [
          input.type,
          { count: input.count },
        ])
      ),
    });

    expect(isWorkable(world, site)).toBe(true);
  });

  it("works a site being built, its materials used", () => {
    const world = new World();
    const { site, recipe } = siteIn(world);
    world.entities.add(site, "process", {
      type: "active",
      recipe,
      progress: 0.5,
    });

    expect(isWorkable(world, site)).toBe(true);
  });
});
