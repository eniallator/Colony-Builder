import {
  encEntityId,
  encWorldConfig,
  encWorldConfigUpdate,
} from "@colony-builder/shared";
import {
  isAnyRecord,
  isDiscriminatedObjectOf,
  isObjectOf,
  isOneOf,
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
  isDiscriminatedObjectOf(
    "open",
    isObjectOf({ world: isOptional(isWorldToOpen) })
  ),
  isDiscriminatedObjectOf("close", isAnyRecord),
  isDiscriminatedObjectOf("query", isAnyRecord),
  // Comes with a port for someone to play over, from the tab which has the game.
  isDiscriminatedObjectOf("guest", isAnyRecord),
  // Also only from that tab.
  isDiscriminatedObjectOf("kick", isObjectOf({ id: encEntityId.guard })),
  isDiscriminatedObjectOf(
    "configure",
    isObjectOf({ update: encWorldConfigUpdate.guard })
  )
);
export type WorkerRequest = TypeFromGuard<typeof isWorkerRequest>;

// How the worker says it got on.
export const isWorkerReply = isUnionOf(
  isDiscriminatedObjectOf("claimed", isAnyRecord),
  isDiscriminatedObjectOf("refused", isAnyRecord),
  isDiscriminatedObjectOf("openFailed", isAnyRecord),
  isDiscriminatedObjectOf("closed", isAnyRecord),
  isDiscriminatedObjectOf("saveFailed", isAnyRecord),
  isDiscriminatedObjectOf(
    "status",
    isObjectOf({ worldId: isOptional(isString) })
  )
);
export type WorkerReply = TypeFromGuard<typeof isWorkerReply>;

// Said on a guest's port once their connection has closed.
export const isGuestRequest = isDiscriminatedObjectOf("leave", isAnyRecord);
export type GuestRequest = TypeFromGuard<typeof isGuestRequest>;

// Said on a guest's port when the worker stops serving them.
export const isGuestReply = isDiscriminatedObjectOf(
  "dropped",
  isObjectOf({ reason: isOneOf("full", "badMessage", "noGame", "kicked") })
);
export type GuestReply = TypeFromGuard<typeof isGuestReply>;

// The name of the database a world is saved in.
export const databaseOf = (worldId: string): string => `world-${worldId}`;
