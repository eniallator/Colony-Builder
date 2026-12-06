import { encDataConfig } from "../config/types.ts";
import {
  encArrayOf,
  encExact,
  encNumber,
  encObjectOf,
  encSetOf,
  encUnionOf,
  encVec2,
  type EncodableType,
} from "../encoding/index.ts";
import { encItemType } from "../item/types.ts";
import { encRecipeId } from "../process/recipes.ts";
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

export const encSetTaskMode = encObjectOf({
  type: encExact("setTaskMode"),
  id: encEntityId,
  mode: encTaskMode,
});
export type SetTaskMode = EncodableType<typeof encSetTaskMode>;

// Has the player drop one of an item at their feet.
export const encDropItemMessage = encObjectOf({
  type: encExact("dropItem"),
  itemType: encItemType,
});
export type DropItemMessage = EncodableType<typeof encDropItemMessage>;

// Sets what a processor makes, once it holds the materials.
export const encChooseRecipeMessage = encObjectOf({
  type: encExact("chooseRecipe"),
  processor: encEntityId,
  recipe: encRecipeId,
});
export type ChooseRecipeMessage = EncodableType<typeof encChooseRecipeMessage>;

// Ends the work on a processor, or its choice of recipe.
export const encEndProcessMessage = encObjectOf({
  type: encExact("endProcess"),
  processor: encEntityId,
});
export type EndProcessMessage = EncodableType<typeof encEndProcessMessage>;

export const encClientMessage = encUnionOf(
  encMoveMessage,
  encUnloadMessage,
  encUnloadEntitiesMessage,
  encAddTasks,
  encRemoveTasks,
  encReorderTask,
  encSetTaskMode,
  encDropItemMessage,
  encChooseRecipeMessage,
  encEndProcessMessage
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
export type TerrainMessage = EncodableType<typeof encLoadMessage>;

export const encServerMessage = encUnionOf(
  encInitMessage,
  encEntitiesMessage,
  encLoadMessage
);
export type ServerMessage = EncodableType<typeof encServerMessage>;
