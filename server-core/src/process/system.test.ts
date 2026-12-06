import {
  createPile,
  defaultDataConfig,
  IDLE_PROCESS,
  recipeIds,
  World,
  type ActiveProcess,
} from "@colony-builder/shared";
import { timeStep } from "@colony-builder/shared/testing";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { processSystem } from "./system.ts";

const [recipe] = recipeIds;

const run = (world: World) => {
  processSystem({
    world,
    time: timeStep(1),
    players: new Map(),
    lastPositions: new Map(),
  });
};

const processing = (progress: number) => {
  const world = new World();
  const pile = createPile(world, Vector.zero(2));
  const process: ActiveProcess = { type: "active", recipe, progress };
  world.entities.add(pile, "process", process);
  return { world, pile, process };
};

describe("processSystem", () => {
  it("queues the recipe again once it's made, putting its outputs in the world", () => {
    const { world, pile } = processing(1);

    run(world);

    expect(world.entities.get(pile, "process")).toEqual({
      type: "queued",
      recipe,
    });
    const dropped = world.entities
      .query("canPickup")
      .map(id => world.entities.get(id, "inventory"));
    const { outputs } = defaultDataConfig.processing.recipes[recipe];
    expect(dropped).toHaveLength(outputs.length);
    expect(dropped).toEqual(
      expect.arrayContaining(
        outputs.map(({ type: tpe, count }) => ({ [tpe]: { count } }))
      )
    );
  });

  it("leaves a process which isn't finished", () => {
    const { world, pile, process } = processing(0.5);

    run(world);

    expect(world.entities.get(pile, "process")).toEqual(process);
    expect(world.entities.query("canPickup")).toEqual([]);
  });

  it("leaves an idle process", () => {
    const world = new World();
    const pile = createPile(world, Vector.zero(2));

    run(world);

    expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
    expect(world.entities.query("canPickup")).toEqual([]);
  });

  it("leaves a queued recipe", () => {
    const world = new World();
    const pile = createPile(world, Vector.zero(2));
    world.entities.add(pile, "process", { type: "queued", recipe });

    run(world);

    expect(world.entities.get(pile, "process")).toEqual({
      type: "queued",
      recipe,
    });
  });
});
