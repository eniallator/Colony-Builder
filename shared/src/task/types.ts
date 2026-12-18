import { isNumber } from "deep-guards";
import { tuple, unsafeTag, type Tagged } from "niall-utils/core";

import {
  binaryEncodable,
  codNumber,
  encArrayOf,
  encExact,
  encMapOf,
  encNonEmptyArray,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encTagged,
  encTupleOf,
  encUnionOf,
  type EncodableType,
  type EncodableWritableType,
} from "../encoding/index.ts";
import { encFacing } from "../geometry/facing.ts";
import { encItem, encItemType } from "../item/types.ts";
import { encProcessAction } from "../process/types.ts";
import { encBuildingType } from "../world/entity/buildings.ts";
import { encEntityId } from "../world/entity/id.ts";
import { structureRefShape } from "../world/structure/types.ts";

const encEndsAt = encOptional(
  binaryEncodable(
    (value): value is number =>
      isNumber(value) && Number.isFinite(value) && value >= 0,
    codNumber.f64
  )
);

export const encGatherTile = encObjectOf({
  type: encExact("gatherTile"),
  target: encTupleOf(encNumber("f64"), encNumber("f64")),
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
  ...structureRefShape,
  endsAt: encEndsAt,
});
export type GatherStructure = EncodableWritableType<typeof encGatherStructure>;

export const encDropInventory = encObjectOf({
  type: encExact("dropInventory"),
  /** Left out, it drops wherever the entity is. */
  target: encOptional(encTupleOf(encNumber("f64"), encNumber("f64"))),
  /** Up to the count of each. Everything, if left out. */
  items: encOptional(encArrayOf(encItem)),
});
export type DropInventory = EncodableWritableType<typeof encDropInventory>;

export const encTransferInventory = encObjectOf({
  type: encExact("transferInventory"),
  targetId: encEntityId,
  /** Whether items go to the target, or come from it. */
  direction: encOneOf(["give", "take"]),
  /** Up to the count of each. Everything, if left out. */
  items: encOptional(encArrayOf(encItem)),
});
export type TransferInventory = EncodableWritableType<
  typeof encTransferInventory
>;

export const encPlaceItem = encObjectOf({
  type: encExact("placeItem"),
  itemType: encItemType,
  target: encTupleOf(encNumber("f64"), encNumber("f64")),
  /** Which way what is placed turns: to the right, if left out. */
  facing: encOptional(encFacing),
});
export type PlaceItem = EncodableWritableType<typeof encPlaceItem>;

/**
 * Puts a site of a building where it is asked for, out of the materials the
 * entity holds. The entity must hold the item which is the tool for building,
 * which is not used up.
 */
export const encPlaceBuilding = encObjectOf({
  type: encExact("placeBuilding"),
  building: encBuildingType,
  target: encTupleOf(encNumber("f64"), encNumber("f64")),
  /** Which way it turns: to the right, if left out. */
  facing: encOptional(encFacing),
});
export type PlaceBuilding = EncodableWritableType<typeof encPlaceBuilding>;

// Adds its work to the process on a processor.
export const encWorkProcess = encObjectOf({
  type: encExact("workProcess"),
  processor: encEntityId,
  /** Done to the process once the worker is there, before it starts work. */
  action: encOptional(encProcessAction),
});
export type WorkProcess = EncodableWritableType<typeof encWorkProcess>;

export const encTask = encUnionOf(
  encGatherTile,
  encGatherEntity,
  encGatherStructure,
  encDropInventory,
  encTransferInventory,
  encPlaceItem,
  encPlaceBuilding,
  encWorkProcess
);
export type Task = EncodableWritableType<typeof encTask>;

export type TaskId = Tagged<number, "TaskId">;
export const unsafeTaskId = unsafeTag<TaskId>();
export const encTaskId = encTagged<TaskId>(encNumber("u16"));

export const TASK_MODES = tuple("rest", "once", "loop");
export type TaskMode = (typeof TASK_MODES)[number];

export const encTaskMode = encOneOf(TASK_MODES);

/** Something a player can do to the task list of an entity. */
export const encTaskAction = encUnionOf(
  // Puts tasks in the list, at its end if `index` is left out.
  encObjectOf({
    type: encExact("add"),
    tasks: encNonEmptyArray(encTask, "u16"),
    index: encOptional(encNumber("u16")),
  }),
  encObjectOf({
    type: encExact("remove"),
    ids: encNonEmptyArray(encTaskId, "u16"),
  }),
  encObjectOf({
    type: encExact("reorder"),
    taskId: encTaskId,
    index: encNumber("u16"),
  }),
  encObjectOf({ type: encExact("setMode"), mode: encTaskMode })
);
export type TaskAction = EncodableType<typeof encTaskAction>;

export const encTaskList = encObjectOf({
  tasks: encMapOf(encTaskId, encTask),
  nextId: encTaskId,
  mode: encTaskMode,
});
export type TaskList = EncodableWritableType<typeof encTaskList>;
