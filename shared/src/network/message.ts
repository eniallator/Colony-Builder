import { encDataConfig } from "../config/types.ts";
import {
  encExact,
  encNonEmptyArray,
  encNumber,
  encObjectOf,
  encOptional,
  encSetOf,
  encUnionOf,
  encVec2,
  type EncodableType,
} from "../encoding/index.ts";
import { encProcessAction } from "../process/types.ts";
import { encTask, encTaskId, encTaskMode } from "../task/types.ts";
import { encTime } from "../time.ts";
import {
  encEntityId,
  encEntitySnapshot,
  encRegionId,
  encWorldSnapshot,
} from "../world/index.ts";

// Client

export const encMoveMessage = encObjectOf({
  type: encExact("move"),
  position: encVec2,
});
export type MoveMessage = EncodableType<typeof encMoveMessage>;

export const encUnloadMessage = encObjectOf({
  type: encExact("unload"),
  ids: encNonEmptyArray(encRegionId),
});
export type UnloadMessage = EncodableType<typeof encUnloadMessage>;

export const encUnloadEntitiesMessage = encObjectOf({
  type: encExact("unloadEntities"),
  ids: encNonEmptyArray(encEntityId),
});
export type UnloadEntitiesMessage = EncodableType<
  typeof encUnloadEntitiesMessage
>;

export const encAddTasks = encObjectOf({
  type: encExact("addTasks"),
  id: encEntityId,
  tasks: encNonEmptyArray(encTask, "u16"),
  /** Where in the list they go: at its end, if left out. */
  index: encOptional(encNumber("u16")),
});
export type AddTasks = EncodableType<typeof encAddTasks>;

export const encRemoveTasks = encObjectOf({
  type: encExact("removeTasks"),
  id: encEntityId,
  ids: encNonEmptyArray(encTaskId, "u16"),
});
export type RemoveTasks = EncodableType<typeof encRemoveTasks>;

export const encReorderTask = encObjectOf({
  type: encExact("reorderTask"),
  id: encEntityId,
  taskId: encTaskId,
  index: encNumber("u16"),
});
export type ReorderTask = EncodableType<typeof encReorderTask>;

export const encSetTaskMode = encObjectOf({
  type: encExact("setTaskMode"),
  id: encEntityId,
  mode: encTaskMode,
});
export type SetTaskMode = EncodableType<typeof encSetTaskMode>;

// Something done to a processor's process.
export const encProcessActionMessage = encObjectOf({
  type: encExact("processAction"),
  processor: encEntityId,
  action: encProcessAction,
});
export type ProcessActionMessage = EncodableType<
  typeof encProcessActionMessage
>;

export const encClientMessage = encUnionOf(
  encMoveMessage,
  encUnloadMessage,
  encUnloadEntitiesMessage,
  encAddTasks,
  encRemoveTasks,
  encReorderTask,
  encSetTaskMode,
  encProcessActionMessage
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

export const encEntitiesMessage = encObjectOf({
  type: encExact("entities"),
  snapshot: encEntitySnapshot,
  despawned: encSetOf(encEntityId, "u16"),
});
export type EntitiesMessage = EncodableType<typeof encEntitiesMessage>;

export const encLoadMessage = encObjectOf({
  type: encExact("load"),
  snapshot: encWorldSnapshot,
});
export type LoadMessage = EncodableType<typeof encLoadMessage>;

export const encServerMessage = encUnionOf(
  encInitMessage,
  encEntitiesMessage,
  encLoadMessage
);
export type ServerMessage = EncodableType<typeof encServerMessage>;
