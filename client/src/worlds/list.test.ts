import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { databaseOf } from "../../worker/protocol.ts";
import { createWorld, deleteWorld, listWorlds, updateWorld } from "./list.ts";

const deleteDatabase = vi.fn();

beforeEach(() => {
  localStorage.clear();
  deleteDatabase.mockReset();
  vi.stubGlobal("indexedDB", { deleteDatabase });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(1000);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("listWorlds", () => {
  it.each([
    ["nothing", null],
    ["something unreadable", "{"],
    ["something else", "{}"],
  ])("has no worlds when %s is stored", (_, stored) => {
    if (stored != null) localStorage.setItem("worlds", stored);

    expect(listWorlds()).toEqual([]);
  });

  it("gives the most recently played first", () => {
    const older = createWorld("older", "seed");
    vi.setSystemTime(2000);
    const newer = createWorld("newer", "seed");

    expect(listWorlds()).toEqual([newer, older]);
  });
});

describe("createWorld", () => {
  it("adds a world with the name and seed given", () => {
    const world = createWorld("Home", "a seed");

    expect(world).toMatchObject({
      name: "Home",
      seed: "a seed",
      lastPlayed: 1000,
    });
    expect(listWorlds()).toEqual([world]);
  });

  it("gives a world with no seed a random one", () => {
    const [first, second] = [createWorld("a", ""), createWorld("b", "")];

    expect(first.seed).not.toBe("");
    expect(second.seed).not.toBe(first.seed);
    expect(second.id).not.toBe(first.id);
  });
});

describe("updateWorld", () => {
  it("changes only the world named", () => {
    const other = createWorld("other", "seed");
    const world = createWorld("old", "seed");

    updateWorld(world.id, { name: "new" });

    const find = (id: string) =>
      listWorlds().find(found => found.id === id) ?? raise(new Error("Lost"));
    expect(find(world.id)).toEqual({ ...world, name: "new" });
    expect(find(other.id)).toEqual(other);
  });
});

describe("deleteWorld", () => {
  it("forgets the world and deletes what it saved", () => {
    const kept = createWorld("kept", "seed");
    const world = createWorld("gone", "seed");

    deleteWorld(world.id);

    expect(listWorlds()).toEqual([kept]);
    expect(deleteDatabase).toHaveBeenCalledExactlyOnceWith(
      databaseOf(world.id)
    );
  });
});
