import type { TaskRunner, TaskRunnerRegistry, TaskType } from "../types.ts";
import {
  gatherEntityRunner,
  gatherStructureRunner,
  gatherTileRunner,
} from "./gather.ts";
import { dropInventoryRunner, transferInventoryRunner } from "./inventory.ts";
import { placeItemRunner } from "./place.ts";
import { workProcessRunner } from "./work.ts";

export const taskRunnerRegistry: Record<TaskType, TaskRunner> = {
  gatherTile: gatherTileRunner,
  gatherEntity: gatherEntityRunner,
  gatherStructure: gatherStructureRunner,
  dropInventory: dropInventoryRunner,
  transferInventory: transferInventoryRunner,
  placeItem: placeItemRunner,
  workProcess: workProcessRunner,
} satisfies TaskRunnerRegistry;

export * from "./gather.ts";
export * from "./inventory.ts";
export * from "./place.ts";
export * from "./work.ts";
