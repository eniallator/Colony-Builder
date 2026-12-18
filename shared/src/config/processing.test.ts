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

  it("gives each building a recipe which takes what it is built from", () => {
    const inputs = [{ type: itemType, count: 3 }];
    const { recipes, construction } = createProcessingConfig({
      recipes: { first, second },
      processors: {},
      construction: { [processorType]: { duration, inputs, rules: [] } },
    });

    const site = construction.get(processorType);

    expect(site?.duration).toBe(duration);
    expect(site != null && recipes[site.recipe]).toEqual({
      inputs,
      outputs: [],
    });
  });

  it("gives the recipes of buildings ids after those it is given", () => {
    const { recipes, construction } = createProcessingConfig({
      recipes: { first, second },
      processors: {},
      construction: {
        [processorType]: { duration, inputs: [], rules: [] },
      },
    });

    expect(construction.get(processorType)?.recipe).toBe(recipes.length - 1);
  });

  it("keeps where each building can be placed", () => {
    const rules = [{ type: "deniedTiles", tiles: new Set<never>() }] as const;
    const { construction } = createProcessingConfig({
      recipes: {},
      processors: {},
      construction: {
        [processorType]: { duration, inputs: [], rules: [...rules] },
      },
    });

    expect(construction.get(processorType)?.rules).toEqual(rules);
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
