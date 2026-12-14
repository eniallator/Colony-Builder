import type {
  EntityId,
  Inventory,
  Pos,
  Task,
  Time,
  World,
} from "@colony-builder/shared";

export interface EntityParams {
  id: EntityId;
  position: Pos;
  inventory: Inventory | undefined;
}

// `changed`: the runner mutated its task, so the task list has to be re-added
interface TaskRunResult {
  done: boolean;
  changed?: boolean;
}

export interface TaskRunnerCtx<T extends Task> {
  entity: EntityParams;
  task: T;
  world: World;
  time: Time;
}

export type TaskRunner<T extends Task> = (
  ctx: TaskRunnerCtx<T>
) => TaskRunResult;

export type TaskByType = { [K in Task["type"]]: Extract<Task, { type: K }> };

export type TaskRunners = {
  [K in keyof TaskByType]: TaskRunner<TaskByType[K]>;
};
