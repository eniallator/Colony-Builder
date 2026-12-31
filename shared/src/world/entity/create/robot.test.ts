import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../../../config/index.ts";
import { unsafeTaskId, type Task } from "../../../task/types.ts";
import { World } from "../../world.ts";
import { createRobot } from "./robot.ts";

describe("createRobot", () => {
  const { entities, robot } = defaultWorldConfig;

  it("spawns a robot with nothing to carry or do", () => {
    const world = new World();

    const id = createRobot(world);

    expect(world.entities.read(id)).toMatchObject({
      type: "robot",
      position: [0, 0],
      bounds: entities.bounds.robot,
      facing: "down",
      speed: robot.speed,
      inventory: { items: {} },
      taskList: { tasks: new Map(), nextId: unsafeTaskId(0), mode: "loop" },
    });
  });

  it("numbers the tasks it is given, where it is put", () => {
    const world = new World();
    const task = {} as Task;

    const id = createRobot(world, [2, 3], [task]);

    expect(world.entities.get(id, "position")).toEqual([2, 3]);
    expect(world.entities.get(id, "taskList")).toMatchObject({
      tasks: new Map([[unsafeTaskId(0), task]]),
      nextId: unsafeTaskId(1),
    });
  });
});
