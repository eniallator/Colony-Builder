import { isNumber } from "deep-guards";
import { unsafeTag, type Tagged } from "niall-utils/core";

import {
  binaryEncodable,
  codF32,
  encBoolean,
  encExact,
  encMapOf,
  encNumber,
  encObjectOf,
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

export const encTask = encUnionOf(
  encGatherTile,
  encGatherEntity,
  encGatherStructure,
  encDropInventory,
  encPlaceItem
);
export type Task = EncodableWritableType<typeof encTask>;

export type TaskId = Tagged<number, "TaskId">;
export const unsafeTaskId = unsafeTag<TaskId>();
export const encTaskId = encTagged<TaskId>(encNumber("u16"));

export const encTaskList = encObjectOf({
  // In the order they're worked through.
  tasks: encMapOf(encTaskId, encTask),
  // Where to look for the next task's id; see `addTasks`.
  nextId: encTaskId,
  repeat: encBoolean,
  // While off, none of the tasks are worked on.
  enabled: encBoolean,
});
export type TaskList = EncodableWritableType<typeof encTaskList>;
