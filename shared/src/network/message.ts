import {
  encArrayOf,
  encBoolean,
  encExact,
  encNumber,
  encObjectOf,
  encSetOf,
  encUnionOf,
  encVec2,
  type EncodableType,
} from "../encoding/index.ts";
import { encTask, encTaskId } from "../task/types.ts";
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
  ids: encArrayOf(encRegionId, { runPrecision: "u16" }),
});
export type UnloadMessage = EncodableType<typeof encUnloadMessage>;

export const encUnloadEntitiesMessage = encObjectOf({
  type: encExact("unloadEntities"),
  ids: encArrayOf(encEntityId),
});
export type UnloadEntitiesMessage = EncodableType<
  typeof encUnloadEntitiesMessage
>;

export const encAddTasks = encObjectOf({
  type: encExact("addTasks"),
  id: encEntityId,
  tasks: encArrayOf(encTask),
});
export type AddTasks = EncodableType<typeof encAddTasks>;

export const encRemoveTasks = encObjectOf({
  type: encExact("removeTasks"),
  id: encEntityId,
  ids: encArrayOf(encTaskId, { lengthPrecision: "u8" }),
});
export type RemoveTasks = EncodableType<typeof encRemoveTasks>;

export const encReorderTask = encObjectOf({
  type: encExact("reorderTask"),
  id: encEntityId,
  taskId: encTaskId,
  index: encNumber("u8"),
});
export type ReorderTasks = EncodableType<typeof encReorderTask>;

export const encRepeatTasks = encObjectOf({
  type: encExact("repeatTasks"),
  id: encEntityId,
  repeat: encBoolean,
});
export type RepeatTasks = EncodableType<typeof encRepeatTasks>;

export const encEnableTasks = encObjectOf({
  type: encExact("enableTasks"),
  id: encEntityId,
  enabled: encBoolean,
});
export type EnableTasks = EncodableType<typeof encEnableTasks>;

export const encClientMessage = encUnionOf(
  encMoveMessage,
  encUnloadMessage,
  encUnloadEntitiesMessage,
  encAddTasks,
  encRemoveTasks,
  encReorderTask,
  encRepeatTasks,
  encEnableTasks
);
export type ClientMessage = EncodableType<typeof encClientMessage>;

// Server

export const encInitMessage = encObjectOf({
  type: encExact("init"),
  id: encEntityId,
  time: encTime,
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
export type TerrainMessage = EncodableType<typeof encLoadMessage>;

export const encServerMessage = encUnionOf(
  encInitMessage,
  encEntitiesMessage,
  encLoadMessage
);
export type ServerMessage = EncodableType<typeof encServerMessage>;
