import {
  getDataConfig,
  getRecipe,
  itemTypes,
  World,
  type DismantlingProcess,
  type EntityId,
  type Inventory,
  type Item,
  type ItemType,
  type Placeable,
  type Pos,
} from "@colony-builder/shared";
import {
  droppedItems,
  entityParams,
  findRecipeId,
} from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { afterEach, describe, expect, it } from "vitest";

import { finishDismantling } from "./dismantle.ts";

const { processing, placing } = getDataConfig();
const { placeables } = placing;
const position: Pos = [5.5, 5.5];

// A building founded by placing an item, and what it takes to make and build.
const [founderItem, founder] =
  [...placeables].find(
    (entry): entry is [ItemType, Extract<Placeable, { domain: "entity" }>] =>
      entry[1].domain === "entity" && processing.construction.has(entry[1].type)
  ) ?? raise(new Error("Nothing places a building"));
const built = founder.type;
const { recipe: buildRecipe } =
  processing.construction.get(built) ?? raise(new Error("Nothing builds it"));
const makeRecipe = findRecipeId(
  id => processing.processors.get(built)?.recipes.has(id) === true
);

// Something which nothing else here accounts for.
const keepsake =
  itemTypes.find(
    tpe =>
      tpe !== founderItem &&
      [buildRecipe, makeRecipe].every(id =>
        getRecipe(id).inputs.every(input => input.type !== tpe)
      )
  ) ?? raise(new Error("Every item is accounted for"));

const keepsakes: Item = { type: keepsake, count: 2 };
const founding: Item = { type: founderItem, count: founder.cost };

/** What putting all of the items together comes to, by type. */
const tally = (...groups: Item[][]) => {
  const totals: Partial<Record<ItemType, number>> = {};
  for (const { type, count } of groups.flat()) {
    totals[type] = (totals[type] ?? 0) + count;
  }
  return totals;
};

/** What the inventories hold between them, by type. */
const countsIn = (...inventories: Inventory[]) =>
  tally(
    inventories.flatMap(({ items }) =>
      Object.entries(items).map(([type, { count }]) => ({
        type: type as ItemType,
        count,
      }))
    )
  );

describe("finishDismantling", () => {
  // The first of the placeables is put back after the tests which remove it.
  afterEach(() => {
    placeables.set(founderItem, founder);
  });

  // A processor being taken apart, which was doing `previous`, and a worker.
  const scene = (
    previous: DismantlingProcess["previous"] = { type: "idle" },
    workerInventory: Inventory = { items: {} },
    asSite: boolean = false
  ) => {
    const world = new World();
    const process: DismantlingProcess = {
      type: "dismantling",
      progress: 1,
      previous,
    };
    const processor = world.entities.spawn({
      position,
      inventory: { items: { [keepsake]: { count: keepsakes.count } } },
      process,
      ...(asSite
        ? { type: "site", result: { type: built, facing: "right" } }
        : { type: built }),
    });
    const worker = world.entities.spawn({
      position,
      inventory: workerInventory,
    });
    const finish = () => {
      finishDismantling(world, processor, process, entityParams(world, worker));
    };
    const held = (id: EntityId) => world.entities.get(id, "inventory");
    return { world, processor, worker, finish, held };
  };

  it("gives whoever finishes what it held, what it was built from and what founded it", () => {
    const { world, processor, worker, finish, held } = scene();

    finish();

    expect(countsIn(held(worker))).toEqual(
      tally([keepsakes], getRecipe(buildRecipe).inputs, [founding])
    );
    expect(world.entities.optGet(processor, "position")).toBeUndefined();
  });

  it("gives back the materials of a recipe under way", () => {
    const { worker, finish, held } = scene({
      type: "active",
      recipe: makeRecipe,
      progress: 0.5,
    });

    finish();

    expect(countsIn(held(worker))).toEqual(
      tally(
        [keepsakes],
        getRecipe(makeRecipe).inputs,
        getRecipe(buildRecipe).inputs,
        [founding]
      )
    );
  });

  it("gives back a site's materials just once, from the work which used them", () => {
    const { worker, finish, held } = scene(
      { type: "active", recipe: buildRecipe, progress: 0.5 },
      { items: {} },
      true
    );

    finish();

    expect(countsIn(held(worker))).toEqual(
      tally([keepsakes], getRecipe(buildRecipe).inputs, [founding])
    );
  });

  it("leaves what there is no room for on the ground", () => {
    const { world, worker, finish, held } = scene(undefined, {
      items: {},
      types: [],
    });

    finish();

    expect(held(worker).items).toEqual({});
    expect(countsIn(...droppedItems(world))).toEqual(
      tally([keepsakes], getRecipe(buildRecipe).inputs, [founding])
    );
  });

  it("drops it all on the ground for a worker with no inventory", () => {
    const { world, worker, finish } = scene(undefined, undefined);
    world.entities.delete(worker, "inventory");

    finish();

    expect(countsIn(...droppedItems(world))).toEqual(
      tally([keepsakes], getRecipe(buildRecipe).inputs, [founding])
    );
  });

  it("gives back no more than the rest with nothing which founds it", () => {
    placeables.delete(founderItem);
    const { worker, finish, held } = scene();

    finish();

    expect(countsIn(held(worker))).toEqual(
      tally([keepsakes], getRecipe(buildRecipe).inputs)
    );
  });
});
