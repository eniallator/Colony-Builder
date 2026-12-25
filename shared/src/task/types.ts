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
  encUnionOf,
  type EncodableType,
  type EncodableWritableType,
} from "../encoding/index.ts";
import { encFacing } from "../geometry/facing.ts";
import { encPos } from "../geometry/pos.ts";
import { encItem } from "../item/types.ts";
import { encProcessAction } from "../process/types.ts";
import { encEntityId } from "../world/entity/id.ts";
import { encGameRef } from "../world/game-ref.ts";
import { encPlacedKind } from "../world/placed-kind.ts";

const encEndsAt = encOptional(
  binaryEncodable(
    (value): value is number =>
      isNumber(value) && Number.isFinite(value) && value >= 0,
    codNumber.f64
  )
);

// Where the entity a task is aimed at was last seen, which the server keeps.
const encSeenAt = encOptional(encPos);

export const encGather = encObjectOf({
  type: encExact("gather"),
  target: encGameRef,
  endsAt: encEndsAt,
  seenAt: encSeenAt,
});
export type Gather = EncodableWritableType<typeof encGather>;

export const encDropInventory = encObjectOf({
  type: encExact("dropInventory"),
  // Left out, it drops wherever the entity is.
  target: encOptional(encPos),
  // Up to the count of each. Everything, if left out.
  items: encOptional(encArrayOf(encItem)),
});
export type DropInventory = EncodableWritableType<typeof encDropInventory>;

export const encTransferInventory = encObjectOf({
  type: encExact("transferInventory"),
  targetId: encEntityId,
  // Whether items go to the target, or come from it.
  direction: encOneOf(["give", "take"]),
  // Up to the count of each. Everything, if left out.
  items: encOptional(encArrayOf(encItem)),
  seenAt: encSeenAt,
});
export type TransferInventory = EncodableWritableType<
  typeof encTransferInventory
>;

/**
 * Puts something into the world, out of what the entity holds. A building is
 * placed as a site, given its materials.
 */
export const encPlace = encObjectOf({
  type: encExact("place"),
  kind: encPlacedKind,
  target: encPos,
  // Where a run of belt ends: where it starts, if left out.
  end: encOptional(encPos),
  // Which ways the ends of a run face: the most natural, if left out.
  facings: encOptional(encObjectOf({ from: encFacing, to: encFacing })),
});
export type Place = EncodableWritableType<typeof encPlace>;

// Adds its work to the process on a processor.
export const encWorkProcess = encObjectOf({
  type: encExact("workProcess"),
  processor: encEntityId,
  // Done to the process once the worker is there, before it starts work.
  action: encOptional(encProcessAction),
  seenAt: encSeenAt,
});
export type WorkProcess = EncodableWritableType<typeof encWorkProcess>;

export const encTask = encUnionOf(
  encGather,
  encDropInventory,
  encTransferInventory,
  encPlace,
  encWorkProcess
);
export type Task = EncodableWritableType<typeof encTask>;

export type TaskId = Tagged<number, "TaskId">;
export const unsafeTaskId = unsafeTag<TaskId>();
export const encTaskId = encTagged<TaskId>(encNumber("u16"));

export const TASK_MODES = tuple("rest", "once", "loop");
export type TaskMode = (typeof TASK_MODES)[number];

export const encTaskMode = encOneOf(TASK_MODES);

// Something a player can do to the task list of an entity.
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
