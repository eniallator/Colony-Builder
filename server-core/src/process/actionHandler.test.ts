import {
  allEntityTypes,
  getRecipe,
  getWorldConfig,
  IDLE_PROCESS,
  isDismantlable,
  plantTypes,
  setWorldConfig,
  unsafeEntityId,
  World,
  type ActiveProcess,
  type EntityId,
  type EntityType,
  type Pos,
  type ProcessAction,
  type RecipeId,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { typedKeys, typedToEntries } from "niall-utils/data";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { handleProcessAction } from "./actionHandler.ts";
import { yieldItems } from "./yield.ts";

// What giving out and dismantling allow is not under test here.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  isDismantlable: vi.fn(),
}));
vi.mock("./yield.ts", () => ({ yieldItems: vi.fn() }));

const { processing } = getWorldConfig();
const position: Pos = [5, 5];

// A type which processes, and a recipe it makes besides another.
const [processorType, { recipes }] =
  typedToEntries(
    processing.processors as Required<typeof processing.processors>
  )[0] ?? raise(new Error("Nothing processes"));
const [recipe = raise(new Error("No recipe")), other] = recipes;
const otherRecipe = other ?? raise(new Error("Only one recipe"));
const noProcessorType =
  allEntityTypes.find(type => processing.processors[type] == null) ??
  raise(new Error("Every type processes"));
const unmadeRecipe = findRecipeId(id => !recipes.includes(id));
const builtType =
  typedKeys(processing.construction).find(
    (type): type is Exclude<EntityType, "site"> => type !== "site"
  ) ?? raise(new Error("Nothing can be built"));

beforeEach(() => {
  vi.mocked(yieldItems).mockReset();
  vi.mocked(isDismantlable).mockReset().mockReturnValue(true);
});

const act = (
  world: World,
  processor: EntityId,
  action: ProcessAction,
  now = 0
) => {
  handleProcessAction(world, processor, action, now);
};

// A processor with nothing under way, or doing `process`.
const spawnProcessor = (
  world: World,
  process: ActiveProcess | typeof IDLE_PROCESS = IDLE_PROCESS
) => world.entities.spawn({ type: processorType, position, process });

// A site, which has the one thing to do.
const spawnSite = (world: World) =>
  world.entities.spawn({
    type: "site",
    position,
    process: IDLE_PROCESS,
    result: { type: builtType },
  });

const processOf = (world: World, id: EntityId) =>
  world.entities.get(id, "process");

describe("handleProcessAction", () => {
  describe("sow", () => {
    const [plant] = plantTypes;
    const sow = (world: World, id: EntityId) => {
      act(world, id, { type: "sow", plant });
    };
    const spawnFarm = (world: World) =>
      world.entities.spawn({ type: "farm", position, process: IDLE_PROCESS });

    it("sets a farm to farming the plant", () => {
      const world = new World();
      const id = spawnFarm(world);

      sow(world, id);

      expect(processOf(world, id)).toEqual({
        type: "farming",
        plant,
        progress: 0,
      });
    });

    it("leaves what isn't a farm alone", () => {
      const world = new World();
      const id = spawnProcessor(world);

      sow(world, id);

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
    });

    it("leaves a farm being taken apart alone", () => {
      const world = new World();
      const id = spawnFarm(world);
      act(world, id, { type: "dismantle" });
      const before = processOf(world, id);

      sow(world, id);

      expect(processOf(world, id)).toBe(before);
    });

    it("refuses a plant with nothing to harvest", () => {
      const config = getWorldConfig();
      setWorldConfig({
        ...config,
        drops: { ...config.drops, structures: {} },
      });
      const world = new World();
      const id = spawnFarm(world);

      sow(world, id);

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
      setWorldConfig(config);
    });
  });

  describe("choose", () => {
    const choose = (world: World, id: EntityId, chosen: RecipeId = recipe) => {
      act(world, id, { type: "choose", recipe: chosen });
    };

    it("queues the recipe on an idle processor", () => {
      const world = new World();
      const id = spawnProcessor(world);

      choose(world, id);

      expect(processOf(world, id)).toEqual({ type: "queued", recipe });
    });

    it("swaps the recipe already queued", () => {
      const world = new World();
      const id = spawnProcessor(world);
      choose(world, id);

      choose(world, id, otherRecipe);

      expect(processOf(world, id)).toEqual({
        type: "queued",
        recipe: otherRecipe,
      });
    });

    it("leaves work under way alone", () => {
      const world = new World();
      const active: ActiveProcess = { type: "crafting", recipe, progress: 0.5 };
      const id = spawnProcessor(world, active);

      choose(world, id, otherRecipe);

      expect(processOf(world, id)).toEqual(active);
    });

    it("leaves a processor which can't make the recipe alone", () => {
      const world = new World();
      const id = spawnProcessor(world);

      choose(world, id, unmadeRecipe);

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
    });

    it("does nothing for something which can't process", () => {
      const world = new World();
      const id = world.entities.spawn({ type: noProcessorType, position });
      const typeless = world.entities.spawn({ position });

      choose(world, id);
      choose(world, typeless);
      choose(world, unsafeEntityId(99));

      expect(world.entities.optGet(id, "process")).toBeUndefined();
      expect(world.entities.optGet(typeless, "process")).toBeUndefined();
    });

    it("doesn't choose a recipe for one being taken apart", () => {
      const world = new World();
      const id = spawnProcessor(world);
      act(world, id, { type: "dismantle" });
      const started = processOf(world, id);

      choose(world, id);

      expect(processOf(world, id)).toBe(started);
    });
  });

  describe("end", () => {
    const end = (world: World, id: EntityId) => {
      act(world, id, { type: "end" });
    };
    const active: ActiveProcess = { type: "crafting", recipe, progress: 0.5 };

    it("gives back the materials of work under way, going idle", () => {
      const world = new World();
      const id = spawnProcessor(world, active);

      end(world, id);

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
      expect(yieldItems).toHaveBeenCalledExactlyOnceWith(
        world,
        id,
        getRecipe(recipe).inputs
      );
    });

    it("clears a queued recipe, giving nothing back", () => {
      const world = new World();
      const id = spawnProcessor(world);
      world.entities.add(id, "process", { type: "queued", recipe });

      end(world, id);

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
      expect(yieldItems).not.toHaveBeenCalled();
    });

    it("does nothing for an idle processor or something which can't process", () => {
      const world = new World();
      const id = spawnProcessor(world);
      const typeless = world.entities.spawn({ position });

      end(world, id);
      end(world, typeless);
      end(world, unsafeEntityId(99));

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
      expect(world.entities.optGet(typeless, "process")).toBeUndefined();
      expect(yieldItems).not.toHaveBeenCalled();
    });

    it("leaves a site waiting, as it only has the one thing to do", () => {
      const world = new World();
      const id = spawnSite(world);
      world.entities.add(id, "process", active);

      end(world, id);

      expect(processOf(world, id)).toBe(active);
    });

    it("puts a site back as far on as its dismantling had left it", () => {
      const world = new World();
      const id = spawnSite(world);
      world.entities.add(id, "process", active);
      act(world, id, { type: "dismantle" });
      const started = processOf(world, id);
      if (started.type !== "dismantling") throw new Error("Not dismantling");
      world.entities.add(id, "process", { ...started, progress: 0.6 });

      end(world, id);

      const after = processOf(world, id);
      expect(after).toMatchObject({ type: "crafting", recipe });
      expect(after.type === "crafting" ? after.progress : NaN).toBeCloseTo(0.4);
    });

    it("puts a site which was never worked back as it was", () => {
      const world = new World();
      const id = spawnSite(world);
      act(world, id, { type: "dismantle" });

      end(world, id);

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
    });

    it("puts back what a dismantle was called off from", () => {
      const world = new World();
      const id = spawnProcessor(world, active);
      act(world, id, { type: "dismantle" });

      end(world, id);

      expect(processOf(world, id)).toEqual(active);
    });
  });

  describe("dismantle", () => {
    it("puts an idle processor to being taken apart, remembering it was idle", () => {
      const world = new World();
      const id = spawnProcessor(world);

      act(world, id, { type: "dismantle" });

      expect(processOf(world, id)).toEqual({
        type: "dismantling",
        progress: 0,
        previous: IDLE_PROCESS,
      });
    });

    it("puts work under way on hold where it has got to", () => {
      const world = new World();
      const id = spawnProcessor(world, {
        type: "crafting",
        recipe,
        progress: 0,
        pace: { at: 10, endsAt: 20, workers: new Set([unsafeEntityId(1)]) },
      });

      act(world, id, { type: "dismantle" }, 15);

      expect(processOf(world, id)).toEqual({
        type: "dismantling",
        progress: 0,
        previous: { type: "crafting", recipe, progress: 0.5 },
      });
    });

    it("takes a site apart from as far as it was built", () => {
      const world = new World();
      const id = spawnSite(world);
      const built = 0.75;
      world.entities.add(id, "process", {
        type: "crafting",
        recipe,
        progress: built,
      });

      act(world, id, { type: "dismantle" });

      expect(processOf(world, id)).toEqual({
        type: "dismantling",
        progress: 1 - built,
        previous: { type: "crafting", recipe, progress: built },
      });
    });

    it("has a site which was never worked already taken apart", () => {
      const world = new World();
      const id = spawnSite(world);

      act(world, id, { type: "dismantle" });

      expect(processOf(world, id)).toEqual({
        type: "dismantling",
        progress: 1,
        previous: IDLE_PROCESS,
      });
    });

    it("leaves what can't be dismantled alone", () => {
      vi.mocked(isDismantlable).mockReturnValue(false);
      const world = new World();
      const id = spawnProcessor(world);

      act(world, id, { type: "dismantle" });

      expect(processOf(world, id)).toBe(IDLE_PROCESS);
    });

    it("doesn't start again over one being taken apart", () => {
      const world = new World();
      const id = spawnProcessor(world);
      act(world, id, { type: "dismantle" });
      const started = processOf(world, id);

      act(world, id, { type: "dismantle" });

      expect(processOf(world, id)).toBe(started);
    });
  });

  it("throws for an action it doesn't know", () => {
    const world = new World();
    const id = spawnProcessor(world);

    expect(() => {
      // as-never-needed: it has to be outside the actions there are.
      act(world, id, { type: "unknown" } as never);
    }).toThrow();
  });
});
