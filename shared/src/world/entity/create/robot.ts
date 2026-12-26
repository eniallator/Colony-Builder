import { getWorldConfig } from "../../../config/index.ts";
import type { Pos } from "../../../geometry/pos.ts";
import { unsafeTaskId, type Task } from "../../../task/types.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";

export const createRobot = (
  world: World,
  position: Pos = [0, 0],
  tasks: Task[] = []
): EntityId => {
  const { entities, robot } = getWorldConfig();

  return world.entities.spawn({
    type: "robot",
    position,
    bounds: entities.bounds.robot,
    facing: "down",
    speed: robot.speed,
    inventory: { items: {} },
    taskList: {
      tasks: new Map(tasks.map((task, i) => [unsafeTaskId(i), task])),
      nextId: unsafeTaskId(tasks.length),
      mode: "loop",
    },
  });
};
