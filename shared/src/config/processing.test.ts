import { describe, expect, it } from "vitest";

import { itemTypes } from "../item/types.ts";
import type { Recipe } from "../process/recipes.ts";
import { allEntityTypes } from "../world/entity/types.ts";
import { createProcessingConfig } from "./processing.ts";

const [itemType] = itemTypes;
const [processorType] = allEntityTypes;
const duration = 1;

const recipeMaking = (count: number): Recipe => ({
  inputs: [],
  outputs: [{ type: itemType, count }],
});
const first = recipeMaking(1);
const second = recipeMaking(2);

describe("createProcessingConfig", () => {
  it("gives processors the id of each recipe they name", () => {
    const { recipes, processors } = createProcessingConfig({
      recipes: { first, second },
      processors: { [processorType]: { duration, recipes: ["second"] } },
      construction: {},
    });

    const offered = [...(processors.get(processorType)?.recipes ?? [])];

    expect(offered.map(id => recipes[id])).toEqual([second]);
  });

  it("gives each building the id of the recipe it names", () => {
    const { recipes, construction } = createProcessingConfig({
      recipes: { first, second },
      processors: {},
      construction: { [processorType]: { duration, recipe: "second" } },
    });

    const site = construction.get(processorType);

    expect(site?.duration).toBe(duration);
    expect(site != null && recipes[site.recipe]).toBe(second);
  });

  it("keeps how long each processor takes", () => {
    const { processors } = createProcessingConfig({
      recipes: { first },
      processors: { [processorType]: { duration, recipes: [] } },
      construction: {},
    });

    expect(processors.get(processorType)?.duration).toBe(duration);
  });

  it("keeps every recipe, named by a processor or not", () => {
    const { recipes } = createProcessingConfig({
      recipes: { first, second },
      processors: {},
      construction: {},
    });

    expect(recipes).toHaveLength(2);
    expect(recipes).toEqual(expect.arrayContaining([first, second]));
  });

  it("only lets processors name its recipes", () => {
    createProcessingConfig({
      recipes: { first },
      // @ts-expect-error: no recipe has this key.
      processors: { [processorType]: { duration, recipes: ["second"] } },
      construction: {},
    });
  });
});
