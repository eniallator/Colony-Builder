import { Vector } from "vectyped";

import { ROBOT_SPEED } from "../../constants.ts";
import { addTasks } from "../../task/helpers.ts";
import { unsafeTaskId, type Task, type TaskList } from "../../task/types.ts";
import type { World } from "../index.ts";
import type { EntityId } from "./types.ts";

export const createRobot = (
  world: World,
  position: Vector<2> = Vector.zero(2),
  tasks: Task[] = []
): EntityId => {
  const taskList: TaskList = {
    tasks: new Map(),
    nextId: unsafeTaskId(0),
    repeat: true,
    enabled: true,
  };
  addTasks(taskList, tasks);

  return world.entities.spawn({
    type: "robot",
    position,
    facing: "down",
    speed: ROBOT_SPEED,
    inventory: {},
    taskList,
  });
};
