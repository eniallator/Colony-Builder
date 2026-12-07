import {
  createPile,
  getRecipe,
  unsafeEntityId,
  World,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { holdsMaterials } from "./helpers.ts";

const recipeId = findRecipeId();
const { type: itemType, count } =
  getRecipe(recipeId).inputs[0] ??
  raise(new Error("A recipe has no materials"));

// A pile holding `held` of the recipe's first material.
const pileHolding = (held: number) => {
  const world = new World();
  const pile = createPile(world, Vector.zero(2));
  world.entities.add(
    pile,
    "inventory",
    held > 0 ? { [itemType]: { count: held } } : {}
  );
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
