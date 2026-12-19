import { raise } from "niall-utils/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { defaultDataConfig, setDataConfig } from "../../../config/index.ts";
import type { Pos } from "../../../geometry/pos.ts";
import type { Inventory } from "../../../item/types.ts";
import { getRecipe } from "../../../process/recipes.ts";
import { World } from "../../index.ts";
import { createSite } from "./site.ts";

const here: Pos = [10, 10];
const result = { type: "carpenter", facing: "down" } as const;

// What is wanted of the recipe is not under test here, only what it is given.
vi.mock(import("../../../process/recipes.ts"), async importOriginal => {
  const original = await importOriginal();
  return { ...original, getRecipe: vi.fn(original.getRecipe) };
});

const { recipe } =
  defaultDataConfig.processing.construction.get(result.type) ??
  raise(new Error("A carpenter can't be built"));
const { inputs } = getRecipe(recipe);

// More than it takes, by this much of each.
const spare = 1;
const stocked = (): Inventory => ({
  items: Object.fromEntries(
    inputs.map(({ type, count }) => [type, { count: count + spare }])
  ),
});

afterEach(() => {
  setDataConfig(defaultDataConfig);
});

describe("createSite", () => {
  it("takes the size of what it will be, waiting for what that takes", () => {
    const world = new World();

    const id = createSite(world, here, result, stocked());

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
    expect(world.entities.get(id, "inventory")).toEqual({
      items: Object.fromEntries(
        inputs.map(({ type, count }) => [type, { count }])
      ),
      types: inputs.map(input => input.type),
      limits: {
        type: "perItem",
        maxPerItem: new Map(inputs.map(input => [input.type, input.count])),
        showEmpty: true,
      },
      readonly: true,
    });
    expect(world.entities.get(id, "result")).toEqual(result);
  });

  it("takes what it needs out of what it is given, leaving the rest", () => {
    const from = stocked();

    createSite(new World(), here, result, from);

    expect(from.items).toEqual(
      Object.fromEntries(inputs.map(({ type }) => [type, { count: spare }]))
    );
  });

  it("needs something to be given what it takes from", () => {
    expect(() => createSite(new World(), here, result)).toThrow();
  });

  it("needs nothing given when the building takes nothing", () => {
    const bare = { ...getRecipe(recipe), inputs: [] };
    vi.mocked(getRecipe).mockReturnValueOnce(bare);

    const world = new World();

    const id = createSite(world, here, result);

    expect(world.entities.get(id, "inventory")).toMatchObject({ items: {} });
  });

  it("throws for what there is no way to build", () => {
    setDataConfig({
      ...defaultDataConfig,
      processing: {
        ...defaultDataConfig.processing,
        construction: new Map(),
      },
    });

    expect(() => createSite(new World(), here, result)).toThrow();
  });
});
