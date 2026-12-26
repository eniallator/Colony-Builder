import { uuidV7 } from "@colony-builder/shared";
import {
  isArrayOf,
  isNumber,
  isObjectOf,
  isString,
  type TypeFromGuard,
} from "deep-guards";
import { attempt } from "niall-utils/core";

import { databaseOf } from "../../worker/protocol.ts";

// Where the browser keeps the list of its worlds.
const WORLDS_KEY = "worlds";

const isSavedWorld = isObjectOf({
  id: isString,
  name: isString,
  seed: isString,
  lastPlayed: isNumber,
});
const isSavedWorlds = isArrayOf(isSavedWorld);

// A world saved in this browser.
export type SavedWorld = TypeFromGuard<typeof isSavedWorld>;

// Every saved world, the most recently played first.
export const listWorlds = (): SavedWorld[] => {
  const stored = localStorage.getItem(WORLDS_KEY) ?? "[]";
  const worlds = attempt(() => JSON.parse(stored) as unknown);

  return isSavedWorlds(worlds)
    ? worlds.toSorted((a, b) => b.lastPlayed - a.lastPlayed)
    : [];
};

const storeWorlds = (worlds: SavedWorld[]): void => {
  localStorage.setItem(WORLDS_KEY, JSON.stringify(worlds));
};

// Applies `changes` to the world with the given id.
export const updateWorld = (
  id: string,
  changes: Partial<Pick<SavedWorld, "name" | "lastPlayed">>
): void => {
  storeWorlds(
    listWorlds().map(world =>
      world.id === id ? { ...world, ...changes } : world
    )
  );
};

// Adds a world, which takes a random seed if given an empty one.
export const createWorld = (name: string, seed: string): SavedWorld => {
  const world: SavedWorld = {
    id: uuidV7(),
    name,
    seed: seed !== "" ? seed : Math.random().toString(36).slice(2),
    lastPlayed: Date.now(),
  };
  storeWorlds([...listWorlds(), world]);
  return world;
};

// Forgets a world and everything saved of it.
export const deleteWorld = (id: string): void => {
  storeWorlds(listWorlds().filter(world => world.id !== id));
  indexedDB.deleteDatabase(databaseOf(id));
};
