import { encWorldConfig, encWorldConfigUpdate } from "../config/types.ts";
import {
  encArrayOf,
  encExact,
  encNonEmptyArray,
  encObjectOf,
  encSetOf,
  encUnionOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encPos } from "../geometry/pos.ts";
import { encTime } from "../system/time.ts";
import { encTaskAction } from "../task/types.ts";
import {
  encCharacter,
  encEntityId,
  encRegionId,
  encWorldSnapshot,
} from "../world/index.ts";
import { encPlayerId } from "./player-id.ts";

// Client

// The most bytes a player may send in one message.
export const MAX_MESSAGE_BYTES = 64 * 1024;

// Asks to play, as the first message of a connection.
export const encJoinMessage = encObjectOf({
  type: encExact("join"),
  playerId: encPlayerId,
  character: encCharacter,
});
export type JoinMessage = EncodableType<typeof encJoinMessage>;

export const encMoveMessage = encObjectOf({
  type: encExact("move"),
  position: encPos,
});
export type MoveMessage = EncodableType<typeof encMoveMessage>;

export const encUnloadMessage = encObjectOf({
  type: encExact("unload"),
  ids: encNonEmptyArray(encRegionId),
});
export type UnloadMessage = EncodableType<typeof encUnloadMessage>;

// Something done to the task list of an entity.
export const encTaskActionMessage = encObjectOf({
  type: encExact("taskAction"),
  id: encEntityId,
  action: encTaskAction,
});
export type TaskActionMessage = EncodableType<typeof encTaskActionMessage>;

export const encClientMessage = encUnionOf(
  encMoveMessage,
  encUnloadMessage,
  encTaskActionMessage,
  encJoinMessage
);
export type ClientMessage = EncodableType<typeof encClientMessage>;

// Server

export const encInitMessage = encObjectOf({
  type: encExact("init"),
  id: encEntityId,
  time: encTime,
  config: encWorldConfig,
});
export type InitMessage = EncodableType<typeof encInitMessage>;

export const encRegionsMessage = encObjectOf({
  type: encExact("regions"),
  snapshot: encWorldSnapshot,
  // The entities to forget.
  removed: encSetOf(encEntityId, "u16"),
});
export type RegionsMessage = EncodableType<typeof encRegionsMessage>;

// Someone who is in the world, as the others may know them.
export const encPlayerInfo = encObjectOf({
  id: encEntityId,
  character: encCharacter,
});
export type PlayerInfo = EncodableType<typeof encPlayerInfo>;

// Everyone who is in the world, sent whenever that changes.
export const encPlayersMessage = encObjectOf({
  type: encExact("players"),
  players: encArrayOf(encPlayerInfo),
});
export type PlayersMessage = EncodableType<typeof encPlayersMessage>;

// Why the server cannot let a client play.
export const encServerError = encUnionOf(
  encObjectOf({ type: encExact("alreadyConnected") }),
  encObjectOf({ type: encExact("serverFull") }),
  encObjectOf({ type: encExact("hostLeft") }),
  encObjectOf({ type: encExact("kicked") })
);
export type ServerError = EncodableType<typeof encServerError>;

export const encErrorMessage = encObjectOf({
  type: encExact("error"),
  error: encServerError,
});
export type ErrorMessage = EncodableType<typeof encErrorMessage>;

// What has been changed about the world's config, sent as it is changed.
export const encWorldConfigUpdateMessage = encObjectOf({
  type: encExact("worldConfigUpdate"),
  update: encWorldConfigUpdate,
});
export type WorldConfigUpdateMessage = EncodableType<
  typeof encWorldConfigUpdateMessage
>;

export const encServerMessage = encUnionOf(
  encInitMessage,
  encRegionsMessage,
  encErrorMessage,
  encPlayersMessage,
  encWorldConfigUpdateMessage
);
export type ServerMessage = EncodableType<typeof encServerMessage>;
