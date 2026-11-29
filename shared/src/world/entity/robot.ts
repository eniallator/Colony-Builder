import { Vector } from "vectyped";

import { ROBOT_SPEED } from "../../constants.ts";
import { unsafeTaskId, type Task } from "../../task/types.ts";
import type { World } from "../index.ts";
import type { EntityId } from "./types.ts";

export const createRobot = (
  world: World,
  position: Vector<2> = Vector.zero(2),
  tasks: Task[] = []
): EntityId =>
  world.entities.spawn({
    type: "robot",
    position,
    facing: "down",
    speed: ROBOT_SPEED,
    inventory: {},
    taskList: {
      tasks: new Map(tasks.map((task, i) => [unsafeTaskId(i), task])),
      nextId: unsafeTaskId(tasks.length),
      repeat: true,
      enabled: true,
    },
  });
