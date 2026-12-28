import { encWorldConfig } from "@colony-builder/shared";
import {
  isExact,
  isObjectOf,
  isOptional,
  isString,
  isUnionOf,
  type TypeFromGuard,
} from "deep-guards";

// The config is what the world starts on, if it is new.
const isWorldToOpen = isObjectOf({
  id: isString,
  config: encWorldConfig.guard,
});
export type WorldToOpen = TypeFromGuard<typeof isWorldToOpen>;

// What a tab asks of the game worker, besides the bytes of the game itself.
export const isWorkerRequest = isUnionOf(
  // Claims the browser's one game, running a world unless it is played elsewhere.
  isObjectOf({
    type: isExact("open"),
    world: isOptional(isWorldToOpen),
  }),
  isObjectOf({ type: isExact("close") }),
  isObjectOf({ type: isExact("query") })
);
export type WorkerRequest = TypeFromGuard<typeof isWorkerRequest>;

// How the worker says it got on.
export const isWorkerReply = isUnionOf(
  isObjectOf({ type: isExact("claimed") }),
  isObjectOf({ type: isExact("refused") }),
  isObjectOf({ type: isExact("openFailed") }),
  isObjectOf({ type: isExact("closed") }),
  isObjectOf({ type: isExact("saveFailed") }),
  isObjectOf({ type: isExact("status"), worldId: isOptional(isString) })
);
export type WorkerReply = TypeFromGuard<typeof isWorkerReply>;

// The name of the database a world is saved in.
export const databaseOf = (worldId: string): string => `world-${worldId}`;
