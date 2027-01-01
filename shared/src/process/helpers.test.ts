import { raise } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { describe, expect, it } from "vitest";

import { findRecipeId } from "../../testing/recipe.ts";
import { defaultWorldConfig } from "../config/index.ts";
import { unsafeEntityId, type EntityType } from "../world/entity/types.ts";
import { World } from "../world/index.ts";
import {
  canWork,
  holdsMaterials,
  isActiveProcess,
  isDismantlable,
  isRecipeProcess,
  isWorkable,
  progressOf,
} from "./helpers.ts";
import { getRecipe } from "./recipes.ts";
import { IDLE_PROCESS, type Process } from "./types.ts";

const recipeId = findRecipeId();
const { type: itemType, count } =
  getRecipe(recipeId).inputs[0] ??
  raise(new Error("A recipe has no materials"));

// A pile holding `held` of the recipe's first material.
const pileHolding = (held: number) => {
  const world = new World();
  const pile = world.entities.spawn({
    type: "pile",
    position: [0, 0],
    process: IDLE_PROCESS,
    inventory: {
      items: held > 0 ? { [itemType]: { count: held } } : {},
    },
  });
  return { world, pile };
};

const builtType =
  typedKeys(defaultWorldConfig.processing.construction).find(
    (type): type is Exclude<EntityType, "site"> => type !== "site"
  ) ?? raise(new Error("Nothing can be built"));

// A site waiting on the recipe's materials, to become a building.
const siteIn = (world: World) =>
  world.entities.spawn({
    type: "site",
    position: [0, 0],
    process: { type: "queued", recipe: recipeId },
    result: { type: builtType },
  });

describe("isActiveProcess", () => {
  it.each<[Process | undefined, boolean]>([
    [{ type: "crafting", recipe: recipeId, progress: 0 }, true],
    [{ type: "queued", recipe: recipeId }, false],
    [IDLE_PROCESS, false],
    [undefined, false],
  ])("says whether %o is work under way", (process, isActive) => {
    expect(isActiveProcess(process)).toBe(isActive);
  });
});

describe("isRecipeProcess", () => {
  it.each<[Process, boolean]>([
    [{ type: "crafting", recipe: recipeId, progress: 0 }, true],
    [{ type: "queued", recipe: recipeId }, true],
    [IDLE_PROCESS, false],
  ])("says whether %o is a recipe's work", (process, isRecipe) => {
    expect(isRecipeProcess(process)).toBe(isRecipe);
  });
});

describe("progressOf", () => {
  const worked = (
    progress: number,
    pace?: { at: number; endsAt: number }
  ): Process => ({
    type: "crafting",
    recipe: recipeId,
    progress,
    pace: pace != null ? { ...pace, workers: new Set() } : undefined,
  });

  it("is nothing for a process which does no work", () => {
    expect(progressOf(IDLE_PROCESS, 5)).toBe(0);
    expect(progressOf({ type: "queued", recipe: recipeId }, 5)).toBe(0);
  });

  it("is as far on as it was left, when no one works", () => {
    expect(progressOf(worked(0.3), 100)).toBe(0.3);
  });

  it("goes on at the pace from where it was, until it ends", () => {
    const process = worked(0.5, { at: 10, endsAt: 20 });

    expect(progressOf(process, 10)).toBe(0.5);
    expect(progressOf(process, 15)).toBeCloseTo(0.75);
    expect(progressOf(process, 20)).toBe(1);
    expect(progressOf(process, 30)).toBe(1);
  });

  it("goes no further back than it was, for a clock a little behind", () => {
    expect(progressOf(worked(0.5, { at: 10, endsAt: 20 }), 9)).toBe(0.5);
  });

  it("follows the same pace being taken apart", () => {
    const process: Process = {
      type: "dismantling",
      progress: 0,
      previous: { type: "idle" },
      pace: { at: 0, endsAt: 4, workers: new Set() },
    };

    expect(progressOf(process, 1)).toBeCloseTo(0.25);
  });
});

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

describe("isDismantlable", () => {
  const buildable =
    typedKeys(defaultWorldConfig.processing.construction)[0] ??
    raise(new Error("Nothing can be built"));

  const building = () => {
    const world = new World();
    const id = world.entities.spawn({
      type: buildable,
      position: [0, 0],
      process: IDLE_PROCESS,
    });
    return { world, id };
  };

  it("is true of a site", () => {
    const world = new World();
    const site = siteIn(world);

    expect(isDismantlable(world, site)).toBe(true);
  });

  it("is true of a building", () => {
    const { world, id } = building();

    expect(isDismantlable(world, id)).toBe(true);
  });

  it("is false of one already being taken apart", () => {
    const { world, id } = building();
    world.entities.add(id, "process", {
      type: "dismantling",
      progress: 0,
      previous: { type: "idle" },
    });

    expect(isDismantlable(world, id)).toBe(false);
  });

  it("is false of a pile", () => {
    const { world, pile } = pileHolding(0);

    expect(isDismantlable(world, pile)).toBe(false);
  });

  it("is false of what has no process", () => {
    const { world, id } = building();
    world.entities.delete(id, "process");

    expect(isDismantlable(world, id)).toBe(false);
  });
});

describe("canWork", () => {
  it("lets a player work a pile, which a robot can't", () => {
    const { world, pile } = pileHolding(0);
    const player = world.entities.spawn({ type: "player", position: [0, 0] });
    const robot = world.entities.spawn({ type: "robot", position: [0, 0] });

    expect(canWork(world, player, pile)).toBe(true);
    expect(canWork(world, robot, pile)).toBe(false);
  });

  it("lets a robot work what isn't a pile", () => {
    const world = new World();
    const site = siteIn(world);
    const robot = world.entities.spawn({ type: "robot", position: [0, 0] });

    expect(canWork(world, robot, site)).toBe(true);
  });
});

describe("isWorkable", () => {
  it("works a processor which isn't a site, whatever it holds", () => {
    const { world, pile } = pileHolding(0);

    expect(isWorkable(world, pile)).toBe(true);
  });

  it("works nothing without a process", () => {
    expect(isWorkable(new World(), unsafeEntityId(99))).toBe(false);
  });

  it("works a site once it holds what it is built from", () => {
    const world = new World();
    const site = siteIn(world);

    expect(isWorkable(world, site)).toBe(false);

    world.entities.add(site, "inventory", {
      items: Object.fromEntries(
        getRecipe(recipeId).inputs.map(input => [
          input.type,
          { count: input.count },
        ])
      ),
    });

    expect(isWorkable(world, site)).toBe(true);
  });

  it("works a site being taken apart, whatever it holds", () => {
    const world = new World();
    const site = siteIn(world);
    world.entities.add(site, "process", {
      type: "dismantling",
      progress: 0,
      previous: { type: "idle" },
    });

    expect(isWorkable(world, site)).toBe(true);
  });

  it("works a site being built, its materials used", () => {
    const world = new World();
    const site = siteIn(world);
    world.entities.add(site, "process", {
      type: "crafting",
      recipe: recipeId,
      progress: 0.5,
    });

    expect(isWorkable(world, site)).toBe(true);
  });
});
