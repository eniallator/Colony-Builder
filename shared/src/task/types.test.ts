import { describe, expect, it } from "vitest";

import { itemTypes } from "../item/types.ts";
import { buildingTypes } from "../world/entity/buildings.ts";
import { unsafeEntityId } from "../world/entity/id.ts";
import { regionPosToId, unsafeRegionPos } from "../world/space/region.ts";
import { subTilePosToId, unsafeSubTilePos } from "../world/space/sub-tile.ts";
import {
  encGatherStructure,
  encGatherTile,
  encTask,
  encTaskList,
  TASK_MODES,
  unsafeTaskId,
  type GatherStructure,
  type GatherTile,
  type Task,
  type TaskId,
  type TaskList,
} from "./types.ts";

const gatherTile: GatherTile = {
  type: "gatherTile",
  target: [1.5, 2.5],
  endsAt: 0.5,
};

const gatherStructure: GatherStructure = {
  type: "gatherStructure",
  regionId: regionPosToId(unsafeRegionPos([-2, 3])),
  subTileId: subTilePosToId(unsafeSubTilePos([4, 5])),
  endsAt: undefined,
};

const dropInventory: Task = {
  type: "dropInventory",
  target: [3, 4],
};

const quickDrop: Task = {
  type: "dropInventory",
  items: [{ type: itemTypes[0], count: 1 }],
};

const transferInventory: Task = {
  type: "transferInventory",
  targetId: unsafeEntityId(2),
  direction: "take",
};

const placeItem: Task = {
  type: "placeItem",
  itemType: itemTypes[0],
  target: [5.5, 6],
};

const placeBuilding: Task = {
  type: "placeBuilding",
  building: buildingTypes[0],
  target: [5.5, 6],
  facing: "left",
};

const roundTrip = (task: Task) => encTask.decode(encTask.encode(task));

describe("encTask", () => {
  it.each([
    ["gatherTile", gatherTile],
    ["gatherStructure", gatherStructure],
    ["dropInventory", dropInventory],
    ["targetless dropInventory", quickDrop],
    ["transferInventory", transferInventory],
    ["placeItem", placeItem],
    ["placeBuilding", placeBuilding],
  ])("round-trips a %s task", (_, task) => {
    expect(roundTrip(task)).toEqual(task);
  });
});

// The union refuses to encode a value no variant accepts, so the end time
// guard is checked on each variant's own encoding, which does decode it.
describe("task end time", () => {
  it("is rejected when negative on a gatherTile task", () => {
    const bytes = encGatherTile.encode({ ...gatherTile, endsAt: -1 });

    expect(encGatherTile.decode(bytes)).toBeUndefined();
  });

  it("is rejected when negative on a gatherStructure task", () => {
    const bytes = encGatherStructure.encode({
      ...gatherStructure,
      endsAt: -1,
    });

    expect(encGatherStructure.decode(bytes)).toBeUndefined();
  });
});

describe("encTaskList", () => {
  it("round-trips a list of mixed tasks, in order, and its settings", () => {
    const list: TaskList = {
      tasks: new Map<TaskId, Task>([
        [unsafeTaskId(2), gatherTile],
        [unsafeTaskId(0), gatherStructure],
        [unsafeTaskId(1), dropInventory],
      ]),
      nextId: unsafeTaskId(3),
      mode: "once",
    };

    const decoded = encTaskList.decode(encTaskList.encode(list));

    expect(decoded).toEqual(list);
    expect([...(decoded?.tasks.keys() ?? [])]).toEqual([...list.tasks.keys()]);
  });

  it.each(TASK_MODES)("round-trips an empty list in the %s mode", mode => {
    const list: TaskList = {
      tasks: new Map(),
      nextId: unsafeTaskId(0),
      mode,
    };

    expect(encTaskList.decode(encTaskList.encode(list))).toEqual(list);
  });
});
