import { Vector } from "vectyped/classes";

import { getDataConfig } from "../../../config/index.ts";
import { unsafeTaskId, type Task } from "../../../task/types.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";

export const createRobot = (
  world: World,
  position: Vector<2> = Vector.zero(2),
  tasks: Task[] = []
): EntityId =>
  world.entities.spawn({
    type: "robot",
    position,
    bounds: getDataConfig().entities.bounds.robot,
    facing: "down",
    speed: getDataConfig().robot.speed,
    inventory: { items: {} },
    taskList: {
      tasks: new Map(tasks.map((task, i) => [unsafeTaskId(i), task])),
      nextId: unsafeTaskId(tasks.length),
      mode: "loop",
    },
  });
