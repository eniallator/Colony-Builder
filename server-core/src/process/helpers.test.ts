import {
  createPile,
  itemIds,
  unsafeEntityId,
  World,
  type EntityId,
  type Item,
} from "@colony-builder/shared";
import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { cancelProcess, startProcess } from "./helpers.ts";

const [inputId, outputId] = itemIds;
const data = true;

const itemOf = (id: Item["id"], count: number): Item => ({ id, count, data });

// A pile holding `count` of the input item.
const pileHolding = (count: number) => {
  const world = new World();
  const pile = createPile(world, Vector.zero(2));
  world.entities.add(pile, "inventory", { [inputId]: { count, data } });
  return { world, pile };
};

const droppedIn = (world: World) =>
  world.entities
    .query("canPickup")
    .map(id => world.entities.get(id, "inventory"));

const outputs = [itemOf(outputId, 2)];

describe("startProcess", () => {
  it("moves the inputs from the inventory into the process", () => {
    const { world, pile } = pileHolding(5);

    const started = startProcess(world, pile, [itemOf(inputId, 3)], outputs);

    expect(started).toBe(true);
    expect(world.entities.get(pile, "inventory")).toEqual({
      [inputId]: { count: 2, data },
    });
    expect(world.entities.get(pile, "process")).toEqual({
      inputs: [itemOf(inputId, 3)],
      outputs,
      progress: 0,
    });
  });

  it("takes an item entirely when the inputs need all of it", () => {
    const { world, pile } = pileHolding(3);

    startProcess(world, pile, [itemOf(inputId, 3)], outputs);

    expect(world.entities.get(pile, "inventory")).toEqual({});
  });

  it.each([
    ["too little of an input", 2],
    ["none of an input", 0],
  ])("starts nothing with %s", (_name, held) => {
    const { world, pile } = pileHolding(held);
    if (held === 0) world.entities.add(pile, "inventory", {});

    const started = startProcess(world, pile, [itemOf(inputId, 3)], outputs);

    expect(started).toBe(false);
    expect(world.entities.optGet(pile, "process")).toBeUndefined();
    expect(world.entities.get(pile, "inventory")[inputId]?.count ?? 0).toBe(
      held
    );
  });

  it("starts nothing while it is already processing", () => {
    const { world, pile } = pileHolding(6);
    startProcess(world, pile, [itemOf(inputId, 3)], outputs);

    const started = startProcess(world, pile, [itemOf(inputId, 3)], outputs);

    expect(started).toBe(false);
    expect(world.entities.get(pile, "inventory")).toEqual({
      [inputId]: { count: 3, data },
    });
  });

  it("starts nothing on an entity with no inventory", () => {
    const world = new World();
    const id = world.entities.spawn({ position: Vector.zero(2) });

    expect(startProcess(world, id, [], outputs)).toBe(false);
    expect(world.entities.optGet(id, "process")).toBeUndefined();
  });
});

describe("cancelProcess", () => {
  const startedOn = (world: World, pile: EntityId) =>
    startProcess(world, pile, [itemOf(inputId, 3)], outputs);

  it("ends the process, dropping what it held into the world", () => {
    const { world, pile } = pileHolding(3);
    startedOn(world, pile);

    cancelProcess(world, pile);

    expect(world.entities.optGet(pile, "process")).toBeUndefined();
    expect(droppedIn(world)).toEqual([{ [inputId]: { count: 3, data } }]);
  });

  it("does nothing for something which isn't processing", () => {
    const { world, pile } = pileHolding(3);

    cancelProcess(world, pile);
    cancelProcess(world, unsafeEntityId(99));

    expect(droppedIn(world)).toEqual([]);
    expect(world.entities.get(pile, "inventory")).toEqual({
      [inputId]: { count: 3, data },
    });
  });
});
