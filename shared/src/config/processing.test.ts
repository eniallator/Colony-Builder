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
      duration,
      recipes: { first, second },
      processors: { [processorType]: ["second"] },
    });

    const offered = [...(processors.get(processorType) ?? [])];

    expect(offered.map(id => recipes[id])).toEqual([second]);
  });

  it("keeps every recipe, named by a processor or not", () => {
    const { recipes } = createProcessingConfig({
      duration,
      recipes: { first, second },
      processors: {},
    });

    expect(recipes).toHaveLength(2);
    expect(recipes).toEqual(expect.arrayContaining([first, second]));
  });

  it("only lets processors name its recipes", () => {
    createProcessingConfig({
      duration,
      recipes: { first },
      // @ts-expect-error: no recipe has this key.
      processors: { [processorType]: ["second"] },
    });
  });
});
