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

export interface TaskValidatorCtx<T extends Task> {
  world: World;
  id: EntityId;
  task: T;
  /** Whether it is being queued again, having been done. */
  repeat: boolean;
}

export interface TaskRunnerCtx<T extends Task> {
  entity: EntityParams;
  task: T;
  world: World;
  time: Time;
}

// Declared as methods, so a runner for one type of task serves as one for any.
export interface TaskRunner<T extends Task = Task> {
  /** Whether the entity can carry the task out. */
  validate(ctx: TaskValidatorCtx<T>): boolean;
  run(ctx: TaskRunnerCtx<T>): TaskRunResult;
}

export type TaskType = Task["type"];

/** A runner for each type of task, under that type. */
export type TaskRunnerRegistry = {
  [K in TaskType]: TaskRunner<Extract<Task, { type: K }>>;
};
