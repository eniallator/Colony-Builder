import type {
  EntityId,
  Inventory,
  Task,
  Time,
  World,
} from "@colony-builder/shared";
import type { Vector } from "vectyped";

export interface EntityParams {
  id: EntityId;
  position: Vector<2>;
  inventory: Inventory | undefined;
}

// `changed`: the runner mutated its task, so the task list has to be re-added
type TaskRunResult = { done: false; changed: boolean } | { done: true };

export interface TaskRunnerCtx<T extends Task> {
  entity: EntityParams;
  task: T;
  world: World;
  time: Time;
  // How many have worked each processor so far this tick.
  workers: Map<EntityId, number>;
}

export type TaskRunner<T extends Task> = (
  ctx: TaskRunnerCtx<T>
) => TaskRunResult;

export type TaskByType = { [K in Task["type"]]: Extract<Task, { type: K }> };

export type TaskRunners = {
  [K in keyof TaskByType]: TaskRunner<TaskByType[K]>;
};
