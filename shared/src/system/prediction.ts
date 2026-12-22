import {
  conveyorMovementSystem,
  selfMovementSystem,
} from "./movement/index.ts";
import type { System } from "./types.ts";

export const predictionSystems = (
  // oxlint-disable-next-line typescript/no-explicit-any
  ...preMoveSystems: System<any>[]
): System[] => [...preMoveSystems, selfMovementSystem, conveyorMovementSystem];
