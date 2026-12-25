import { cleanTask } from "@colony-builder/shared";

import type { ServerSystem } from "../system/types.ts";
import { taskRunnerRegistry } from "./runners/index.ts";
import { isTargetLoaded, noteTarget } from "./targets.ts";
import type { EntityParams } from "./types.ts";

export const taskSystem: ServerSystem = ({ world, time }) => {
  for (const id of world.querySimulated("taskList", "position")) {
    // Gone if another entity gathered it earlier in this tick.
    const taskList = world.entities.optGet(id, "taskList");
    if (taskList == null || taskList.mode === "rest") continue;
    const entity: EntityParams = {
      id,
      position: world.entities.get(id, "position"),
      inventory: world.entities.optGet(id, "inventory"),
    };

    const [first] = taskList.tasks;
    if (first == null) continue;
    const [taskId, task] = first;
    noteTarget(world, task);
    // It waits, as what isn't loaded can't be told from what has gone.
    if (!isTargetLoaded(world, task)) continue;
    const result = taskRunnerRegistry[task.type].run({
      entity,
      task,
      world,
      time,
    });

    // Components are only tracked as changed when re-added
    if (result.done) {
      taskList.tasks.delete(taskId);
      const repeated = cleanTask(task);
      if (
        taskList.mode === "loop" &&
        taskRunnerRegistry[repeated.type].validate({
          world,
          id,
          task: repeated,
          repeat: true,
        })
      ) {
        // To the back, under the same id.
        taskList.tasks.set(taskId, repeated);
      }
      world.entities.add(id, "taskList", taskList);
      if (entity.inventory != null) {
        world.entities.add(id, "inventory", entity.inventory);
      }
    } else if (result.changed) {
      world.entities.add(id, "taskList", taskList);
    }
  }
};
