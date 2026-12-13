import { raise } from "niall-utils/core";
import { Vector } from "vectyped/classes";
import { afterEach, describe, expect, it } from "vitest";

import { defaultDataConfig, setDataConfig } from "../../../config/index.ts";
import { getRecipe } from "../../../process/recipes.ts";
import { World } from "../../index.ts";
import { createSite } from "./site.ts";

const here = Vector.create(10, 10);
const result = { type: "carpenter", facing: "down" } as const;

afterEach(() => {
  setDataConfig(defaultDataConfig);
});

describe("createSite", () => {
  it("takes the size of what it will be, waiting for what that takes", () => {
    const world = new World();
    const { recipe } =
      defaultDataConfig.processing.construction.get(result.type) ??
      raise(new Error("A carpenter can't be built"));

    const id = createSite(world, here.copy(), result);

    expect(world.entities.get(id, "type")).toBe("site");
    expect(world.entities.get(id, "position")).toEqual(here);
    expect(world.entities.get(id, "bounds")).toEqual(
      defaultDataConfig.entities.bounds[result.type]
    );
    expect(world.entities.get(id, "process")).toEqual({
      type: "queued",
      recipe,
    });
    // Room for just what it takes, each listed from the start.
    const { inputs } = getRecipe(recipe);
    expect(world.entities.get(id, "inventory")).toEqual({
      items: {},
      types: inputs.map(input => input.type),
      max: new Map(inputs.map(input => [input.type, input.count])),
      showEmpty: true,
    });
    expect(world.entities.get(id, "result")).toEqual(result);
  });

  it("throws for what there is no way to build", () => {
    setDataConfig({
      ...defaultDataConfig,
      processing: {
        ...defaultDataConfig.processing,
        construction: new Map(),
      },
    });

    expect(() => createSite(new World(), here.copy(), result)).toThrow();
  });
});
