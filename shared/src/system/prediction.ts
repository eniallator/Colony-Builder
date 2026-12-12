import {
  conveyorMovementSystem,
  selfMovementSystem,
} from "./movement/index.ts";
import type { System } from "./types.ts";

export const reindexEntities: System = ({ world }) => {
  world.indexEntities();
};

export const predictionSystems = (
  // oxlint-disable-next-line typescript/no-explicit-any
  ...preMoveSystems: System<any>[]
): System[] => [
  reindexEntities,
  ...preMoveSystems,
  selfMovementSystem,
  conveyorMovementSystem,
];
