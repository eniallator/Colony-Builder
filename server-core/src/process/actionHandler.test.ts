import {
  createPile,
  createSite,
  defaultDataConfig,
  getRecipe,
  IDLE_PROCESS,
  unsafeEntityId,
  World,
  type ActiveProcess,
  type EntityId,
  type ProcessAction,
  type RecipeId,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { handleProcessAction } from "./actionHandler.ts";

const act = (
  world: World,
  processor: EntityId,
  action: ProcessAction,
  now = 0
) => {
  handleProcessAction(world, processor, action, now);
};

const site = (world: World) =>
  createSite(world, Vector.zero(2), { type: "carpenter", facing: "right" });

// A finished building has nothing under way, but its type says what it is.
const building = (world: World) =>
  world.entities.spawn({
    type: "carpenter",
    position: Vector.zero(2),
    process: IDLE_PROCESS,
  });

describe("handleProcessAction", () => {
  describe("choose", () => {
    const recipe = findRecipeId(
      id =>
        defaultDataConfig.processing.processors.get("pile")?.recipes.has(id) ===
        true
    );

    const choose = (
      world: World,
      processor: EntityId,
      id: RecipeId = recipe
    ) => {
      act(world, processor, { type: "choose", recipe: id });
    };

    it("queues the recipe on an idle pile", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));

      choose(world, pile);

      expect(world.entities.get(pile, "process")).toEqual({
        type: "queued",
        recipe,
      });
    });

    it("swaps the recipe already queued", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      choose(world, pile);
      const other = [
        ...(defaultDataConfig.processing.processors.get("pile")?.recipes ?? []),
      ].find(id => id !== recipe);

      choose(world, pile, other);

      expect(world.entities.get(pile, "process")).toEqual({
        type: "queued",
        recipe: other,
      });
    });

    it("leaves work under way alone", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      const active: ActiveProcess = { type: "active", recipe, progress: 0.5 };
      world.entities.add(pile, "process", active);

      choose(world, pile);

      expect(world.entities.get(pile, "process")).toEqual(active);
    });

    it("leaves a processor which can't make the recipe alone", () => {
      const world = new World();
      const processor = world.entities.spawn({
        type: "robot",
        position: Vector.zero(2),
        process: IDLE_PROCESS,
      });

      choose(world, processor);

      expect(world.entities.get(processor, "process")).toBe(IDLE_PROCESS);
    });

    it("does nothing for something which can't process", () => {
      const world = new World();
      const id = world.entities.spawn({ position: Vector.zero(2) });

      choose(world, id);
      choose(world, unsafeEntityId(99));

      expect(world.entities.optGet(id, "process")).toBeUndefined();
    });

    it("doesn't choose a recipe for a building being taken apart", () => {
      const world = new World();
      const id = building(world);
      act(world, id, { type: "dismantle" });
      const started = world.entities.get(id, "process");
      const carpenterRecipe = findRecipeId(
        recipeId =>
          defaultDataConfig.processing.processors
            .get("carpenter")
            ?.recipes.has(recipeId) === true
      );

      choose(world, id, carpenterRecipe);

      expect(world.entities.get(id, "process")).toBe(started);
    });
  });

  describe("end", () => {
    const recipe = findRecipeId();

    const end = (world: World, processor: EntityId) => {
      act(world, processor, { type: "end" });
    };

    it("drops the materials of work under way, going idle", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      world.entities.add(pile, "process", {
        type: "active",
        recipe,
        progress: 0.5,
      });

      end(world, pile);

      expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
      expect(
        world.entities
          .query("canPickup")
          .map(id => world.entities.get(id, "inventory"))
      ).toEqual(
        getRecipe(recipe).inputs.map(({ type: tpe, count }) => ({
          items: { [tpe]: { count } },
        }))
      );
    });

    it("clears a queued recipe, dropping nothing", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      world.entities.add(pile, "process", { type: "queued", recipe });

      end(world, pile);

      expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
      expect(world.entities.query("canPickup")).toEqual([]);
    });

    it("does nothing for an idle pile or something which can't process", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      const id = world.entities.spawn({ position: Vector.zero(2) });

      end(world, pile);
      end(world, id);
      end(world, unsafeEntityId(99));

      expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
      expect(world.entities.optGet(id, "process")).toBeUndefined();
    });

    it("leaves a site waiting, as it only has the one thing to do", () => {
      const world = new World();
      const id = site(world);
      const before = world.entities.get(id, "process");

      end(world, id);

      expect(world.entities.get(id, "process")).toBe(before);
    });

    it("puts back what a dismantled site was doing, keeping the work it had done", () => {
      const world = new World();
      const id = site(world);
      const active: ActiveProcess = { type: "active", recipe, progress: 0.5 };
      world.entities.add(id, "process", active);
      act(world, id, { type: "dismantle" });

      end(world, id);

      expect(world.entities.get(id, "process")).toEqual(active);
    });
  });

  describe("dismantle", () => {
    it.each([
      ["site", site],
      ["building", building],
    ])(
      "puts a %s to being taken apart, remembering what it was doing",
      (_name, create) => {
        const world = new World();
        const id = create(world);
        const before = world.entities.get(id, "process");

        act(world, id, { type: "dismantle" });

        expect(world.entities.get(id, "process")).toEqual({
          type: "dismantling",
          progress: 0,
          previous: before,
        });
      }
    );

    it("puts work under way on hold where it has got to", () => {
      const world = new World();
      const id = building(world);
      const recipe = findRecipeId();
      world.entities.add(id, "process", {
        type: "active",
        recipe,
        progress: 0,
        pace: { at: 10, endsAt: 20, workers: new Set([unsafeEntityId(1)]) },
      });

      act(world, id, { type: "dismantle" }, 15);

      expect(world.entities.get(id, "process")).toEqual({
        type: "dismantling",
        progress: 0,
        previous: { type: "active", recipe, progress: 0.5 },
      });
    });

    it("leaves a pile alone", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));

      act(world, pile, { type: "dismantle" });

      expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
    });

    it("doesn't start again over one being taken apart", () => {
      const world = new World();
      const id = building(world);
      act(world, id, { type: "dismantle" });
      const started = world.entities.get(id, "process");

      act(world, id, { type: "dismantle" });

      expect(world.entities.get(id, "process")).toBe(started);
    });
  });

  it("throws for an action it doesn't know", () => {
    const world = new World();
    const id = building(world);

    expect(() => {
      // as-never-needed: it has to be outside the actions there are.
      act(world, id, { type: "unknown" } as never);
    }).toThrow();
  });
});
