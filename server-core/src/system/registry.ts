import { predictionSystems } from "@colony-builder/shared";

import { outputSystem, portSystem, processSystem } from "../process/index.ts";
import { taskSystem } from "../task/index.ts";
import { facingSystem } from "./facing.ts";
import { pickupSystem } from "./pickup.ts";
import { sproutSystem } from "./sprout.ts";
import type { ServerSystem } from "./types.ts";

export const serverSystems: ServerSystem[] = [
  ...predictionSystems(taskSystem),
  processSystem,
  outputSystem,
  portSystem,
  pickupSystem,
  sproutSystem,
  // Last, to see where everything has moved to.
  facingSystem,
];
