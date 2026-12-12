import {
  createItem,
  createPile,
  createSite,
  getDataConfig,
  getRecipe,
  IDLE_PROCESS,
  itemTypes,
  portsOf,
  World,
  type ActiveProcess,
  type EntityId,
  type ItemType,
} from "@colony-builder/shared";
import { findRecipeId, timeStep } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import type { ServerSystem } from "../system.ts";
import { portSystem, processSystem } from "./system.ts";

const recipe = findRecipeId();

const run = (world: World, system: ServerSystem = processSystem) => {
  system({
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

/**
 * A finished building facing right, with a recipe chosen which has inputs. It
 * gives the first of those inputs, and where its ports are.
 */
const building = () => {
  const { construction, processors } = getDataConfig().processing;
  const type = "carpenter";
  const site = construction.get(type) ?? raise(new Error("Not buildable"));
  const chosen =
    [...(processors.get(type)?.recipes ?? [])].find(
      id => getRecipe(id).inputs.length > 0
    ) ?? raise(new Error("The building makes nothing"));
  const [first] = getRecipe(chosen).inputs;
  if (first == null) raise(new Error("The recipe takes nothing"));

  const world = new World();
  const id = createSite(world, Vector.create(10, 10), {
    type,
    facing: "right",
  });
  world.entities.add(id, "process", {
    type: "active",
    recipe: site.recipe,
    progress: 1,
  });
  run(world);
  world.entities.add(id, "process", { type: "queued", recipe: chosen });
  const ports = portsOf(
    world.entities.get(id, "position"),
    world.entities.get(id, "bounds"),
    world.entities.get(id, "facing")
  );
  return { world, id, chosen, first, ports };
};

/** Puts `count` of an item of `tpe` at `position`, as a belt would leave it. */
const leaveItem = (
  world: World,
  position: Vector<2>,
  tpe: ItemType,
  count: number
): EntityId => createItem(world, { type: tpe, count }, position);

describe("portSystem", () => {
  it("takes a recipe's input at the port in, up to the runs it takes in advance", () => {
    const { world, id, first, ports } = building();
    const { type: tpe, count } = first;
    const { portRuns } = getDataConfig().conveyor;
    const brought = leaveItem(world, ports.input, tpe, count * (portRuns + 2));

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items[tpe]?.count).toBe(
      count * portRuns
    );
    // What doesn't fit waits at the port.
    expect(world.entities.get(brought, "inventory").items[tpe]?.count).toBe(
      count * 2
    );
  });

  it("takes in all of what fits, leaving nothing behind", () => {
    const { world, id, first, ports } = building();
    const { type: tpe, count } = first;
    const brought = leaveItem(world, ports.input, tpe, count);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items[tpe]?.count).toBe(count);
    expect(world.entities.optGet(brought, "inventory")).toBeUndefined();
  });

  it("leaves what the recipe doesn't take at the port", () => {
    const { world, id, chosen, ports } = building();
    const needed = new Set(getRecipe(chosen).inputs.map(({ type }) => type));
    const other =
      itemTypes.find(tpe => !needed.has(tpe)) ??
      raise(new Error("Every item is needed"));
    const brought = leaveItem(world, ports.input, other, 1);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
    expect(world.entities.get(brought, "inventory").items[other]?.count).toBe(
      1
    );
  });

  it("leaves items which aren't at the port in", () => {
    const { world, id, first, ports } = building();
    leaveItem(world, ports.output, first.type, first.count);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });

  it("takes nothing in while being taken apart", () => {
    const { world, id, chosen, first, ports } = building();
    world.entities.add(id, "process", {
      type: "dismantling",
      progress: 0,
      previous: { type: "queued", recipe: chosen },
    });
    leaveItem(world, ports.input, first.type, first.count);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });

  it("takes nothing in while no recipe is chosen", () => {
    const { world, id, first, ports } = building();
    world.entities.add(id, "process", IDLE_PROCESS);
    leaveItem(world, ports.input, first.type, first.count);

    run(world, portSystem);

    expect(world.entities.get(id, "inventory").items).toEqual({});
  });
});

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
    const { outputs } = getRecipe(recipe);
    expect(dropped).toHaveLength(outputs.length);
    expect(dropped).toEqual(
      expect.arrayContaining(
        outputs.map(({ type: tpe, count }) => ({
          items: { [tpe]: { count } },
        }))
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

  it("turns a finished site into what it was building", () => {
    const world = new World();
    const site = createSite(world, Vector.zero(2), {
      type: "carpenter",
      facing: "up",
    });
    world.entities.add(site, "process", {
      type: "active",
      recipe,
      progress: 1,
    });
    world.entities.add(site, "inventory", {
      items: { [itemTypes[0]]: { count: 1 } },
      types: [],
    });

    run(world);

    expect(world.entities.get(site, "type")).toBe("carpenter");
    expect(world.entities.get(site, "facing")).toBe("up");
    expect(world.entities.optGet(site, "result")).toBeUndefined();
    expect(world.entities.get(site, "process")).toBe(IDLE_PROCESS);
    // What it held but didn't use stays with it, free of the site's limits.
    expect(world.entities.get(site, "inventory")).toEqual({
      items: { [itemTypes[0]]: { count: 1 } },
    });
    expect(world.entities.query("canPickup")).toEqual([]);
  });

  it("puts a building's outputs just outside its output port", () => {
    const { world, id, chosen, ports } = building();
    world.entities.add(id, "process", {
      type: "active",
      recipe: chosen,
      progress: 1,
    });

    run(world);

    const { dropJitterRadius } = getDataConfig().items;
    const dropped = world.entities.query("canPickup");
    expect(dropped).toHaveLength(getRecipe(chosen).outputs.length);
    for (const item of dropped) {
      expect(
        world.entities.get(item, "position").distTo(ports.output)
      ).toBeLessThanOrEqual(dropJitterRadius * Math.SQRT2);
    }
  });

  it("finishes no recipe while being taken apart", () => {
    const { world, id, chosen } = building();
    world.entities.add(id, "process", {
      type: "dismantling",
      progress: 0,
      previous: { type: "active", recipe: chosen, progress: 1 },
    });

    run(world);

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
