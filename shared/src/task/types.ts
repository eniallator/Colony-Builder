import { isNumber } from "deep-guards";
import { tuple, unsafeTag, type Tagged } from "niall-utils/core";

import {
  binaryEncodable,
  codF32,
  encExact,
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encTagged,
  encUnionOf,
  encVec2,
  type EncodableWritableType,
} from "../encoding/index.ts";
import { encItemId } from "../item/types.ts";
import { encEntityId } from "../world/entity/id.ts";
import { encRegionId, encSubRegionId } from "../world/region.ts";

// The time (see `Time`) the task finishes at, set once the entity starts it.
// An end time, not a counter, so a task being worked on isn't resent each tick.
const encEndsAt = encOptional(
  binaryEncodable(
    (value): value is number =>
      isNumber(value) && Number.isFinite(value) && value >= 0,
    codF32
  )
);

export const encGatherTile = encObjectOf({
  type: encExact("gatherTile"),
  target: encVec2,
  endsAt: encEndsAt,
});
export type GatherTile = EncodableWritableType<typeof encGatherTile>;

export const encGatherEntity = encObjectOf({
  type: encExact("gatherEntity"),
  id: encEntityId,
  endsAt: encEndsAt,
});
export type GatherEntity = EncodableWritableType<typeof encGatherEntity>;

export const encGatherStructure = encObjectOf({
  type: encExact("gatherStructure"),
  regionId: encRegionId,
  subRegionId: encSubRegionId,
  endsAt: encEndsAt,
});
export type GatherStructure = EncodableWritableType<typeof encGatherStructure>;

export const encDropInventory = encObjectOf({
  type: encExact("dropInventory"),
  target: encVec2,
});
export type DropInventory = EncodableWritableType<typeof encDropInventory>;

export const encPlaceItem = encObjectOf({
  type: encExact("placeItem"),
  itemId: encItemId,
  target: encVec2,
});
export type PlaceItem = EncodableWritableType<typeof encPlaceItem>;

export const encPlacePile = encObjectOf({
  type: encExact("placePile"),
  target: encVec2,
});
export type PlacePile = EncodableWritableType<typeof encPlacePile>;

export const encTask = encUnionOf(
  encGatherTile,
  encGatherEntity,
  encGatherStructure,
  encDropInventory,
  encPlaceItem,
  encPlacePile
);
export type Task = EncodableWritableType<typeof encTask>;

export type TaskId = Tagged<number, "TaskId">;
export const unsafeTaskId = unsafeTag<TaskId>();
export const encTaskId = encTagged<TaskId>(encNumber("u16"));

/**
 * What an entity does with its task list: leaves it be, works through it once,
 * or goes round it again and again.
 */
export const TASK_MODES = tuple("rest", "once", "loop");
export type TaskMode = (typeof TASK_MODES)[number];

export const encTaskMode = encOneOf(TASK_MODES);

export const encTaskList = encObjectOf({
  tasks: encMapOf(encTaskId, encTask),
  nextId: encTaskId,
  mode: encTaskMode,
});
export type TaskList = EncodableWritableType<typeof encTaskList>;
