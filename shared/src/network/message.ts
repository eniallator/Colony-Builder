import { encDataConfig } from "../config/types.ts";
import {
  encExact,
  encNonEmptyArray,
  encNumber,
  encObjectOf,
  encSetOf,
  encTupleOf,
  encUnionOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encTime } from "../system/time.ts";
import { encTaskAction } from "../task/types.ts";
import { encEntityId, encRegionId, encWorldSnapshot } from "../world/index.ts";

// Client

export const encMoveMessage = encObjectOf({
  type: encExact("move"),
  position: encTupleOf(encNumber("f64"), encNumber("f64")),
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
  encTaskActionMessage
);
export type ClientMessage = EncodableType<typeof encClientMessage>;

// Server

export const encInitMessage = encObjectOf({
  type: encExact("init"),
  id: encEntityId,
  time: encTime,
  config: encDataConfig,
});
export type InitMessage = EncodableType<typeof encInitMessage>;

export const encRegionsMessage = encObjectOf({
  type: encExact("regions"),
  snapshot: encWorldSnapshot,
  // The entities to forget.
  removed: encSetOf(encEntityId, "u16"),
});
export type RegionsMessage = EncodableType<typeof encRegionsMessage>;

export const encServerMessage = encUnionOf(encInitMessage, encRegionsMessage);
export type ServerMessage = EncodableType<typeof encServerMessage>;
