import { raise } from "niall-utils/core";
import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { findRecipeId } from "../../testing/recipe.ts";
import { defaultDataConfig } from "../config/index.ts";
import { unsafeEntityId, type EntityType } from "../world/entity/types.ts";
import {
  createPile,
  createPlayer,
  createRobot,
  createSite,
  World,
} from "../world/index.ts";
import {
  canWork,
  holdsMaterials,
  isBuilding,
  isDismantlable,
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
  const pile = createPile(world, Vector.zero(2));
  world.entities.add(pile, "inventory", {
    items: held > 0 ? { [itemType]: { count: held } } : {},
  });
  return { world, pile };
};

describe("progressOf", () => {
  const worked = (
    progress: number,
    pace?: { at: number; endsAt: number }
  ): Process => ({
    type: "active",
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

describe("isBuilding", () => {
  const spawnOf = (type: EntityType) => {
    const world = new World();
    const id = world.entities.spawn({ type, position: Vector.zero(2) });
    return { world, id };
  };
  const buildable =
    [...defaultDataConfig.processing.construction.keys()][0] ??
    raise(new Error("Nothing can be built"));

  it("is true of what a site becomes", () => {
    const { world, id } = spawnOf(buildable);

    expect(isBuilding(world, id)).toBe(true);
  });

  it("is false of a site, which is not yet one", () => {
    const { world, id } = spawnOf("site");

    expect(isBuilding(world, id)).toBe(false);
  });

  it("is false of a pile, which no site becomes", () => {
    const { world, id } = spawnOf("pile");

    expect(isBuilding(world, id)).toBe(false);
  });

  it("is false of what has no type", () => {
    expect(isBuilding(new World(), unsafeEntityId(99))).toBe(false);
  });
});

describe("isDismantlable", () => {
  const buildable =
    [...defaultDataConfig.processing.construction.keys()][0] ??
    raise(new Error("Nothing can be built"));

  const building = () => {
    const world = new World();
    const id = world.entities.spawn({
      type: buildable,
      position: Vector.zero(2),
      process: IDLE_PROCESS,
    });
    return { world, id };
  };

  it("is true of a site", () => {
    const world = new World();
    const site = createSite(world, Vector.zero(2), {
      type: "carpenter",
      facing: "right",
    });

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
    const player = createPlayer(world);
    const robot = createRobot(world);

    expect(canWork(world, player, pile)).toBe(true);
    expect(canWork(world, robot, pile)).toBe(false);
  });

  it("lets a robot work what isn't a pile", () => {
    const world = new World();
    const site = createSite(world, Vector.zero(2), {
      type: "carpenter",
      facing: "right",
    });

    expect(canWork(world, createRobot(world), site)).toBe(true);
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

  it("works a site being taken apart, whatever it holds", () => {
    const world = new World();
    const { site } = siteIn(world);
    world.entities.add(site, "process", {
      type: "dismantling",
      progress: 0,
      previous: { type: "idle" },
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
