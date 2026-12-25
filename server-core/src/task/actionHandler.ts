import {
  addTasks,
  cleanTask,
  type EntityId,
  type TaskAction,
  type TaskId,
  type TaskList,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import { taskRunnerRegistry } from "./runners/index.ts";
import { noteTarget } from "./targets.ts";

// The id of the task being worked on, if any.
const activeTaskId = ({ mode, tasks }: TaskList): TaskId | undefined =>
  mode !== "rest" ? tasks.keys().next().value : undefined;

/**
 * Makes `edit` to the task list of `id`, if the player may: they manage their
 * own tasks and any robot's, never another player's. A task which stops being
 * the one worked on starts over, unless `keepsProgress`.
 */
const editTasks = (
  world: World,
  playerId: EntityId,
  id: EntityId,
  edit: (taskList: TaskList) => void,
  keepsProgress: boolean = false
): void => {
  const taskList = world.entities.optGet(id, "taskList");
  const hasPermission =
    id === playerId || world.entities.optGet(id, "type") !== "player";
  if (taskList == null || !hasPermission) return;

  const before = activeTaskId(taskList);
  edit(taskList);

  if (!keepsProgress && before != null && before !== activeTaskId(taskList)) {
    // The entity stops walking towards it, and it loses its progress.
    world.entities.delete(id, "destination");
    const task = taskList.tasks.get(before);
    if (task != null) taskList.tasks.set(before, cleanTask(task));
  }
  world.entities.add(id, "taskList", taskList);
};

// Does `action` to the task list of `id` for the player, if they may.
export const handleTaskAction = (
  world: World,
  playerId: EntityId,
  id: EntityId,
  action: TaskAction
): void => {
  switch (action.type) {
    case "add": {
      const { tasks, index } = action;
      // Drops made on the spot are over at once, so nothing needs starting over.
      const onTheSpot = tasks.every(
        task => task.type === "dropInventory" && task.target == null
      );
      editTasks(
        world,
        playerId,
        id,
        taskList => {
          // Progress is the server's to say, so end times are dropped.
          const accepted = tasks
            .filter(task =>
              taskRunnerRegistry[task.type].validate({
                world,
                id,
                task,
                repeat: false,
              })
            )
            .map(cleanTask);
          for (const task of accepted) noteTarget(world, task);
          // A player only works on their latest order, unless it says where in
          // the list it goes.
          if (id === playerId && index == null && accepted.length > 0) {
            taskList.tasks.clear();
          }
          addTasks(taskList, accepted, index);
        },
        onTheSpot
      );
      break;
    }

    case "remove": {
      editTasks(world, playerId, id, taskList => {
        for (const taskId of action.ids) taskList.tasks.delete(taskId);
      });
      break;
    }

    case "reorder": {
      editTasks(world, playerId, id, taskList => {
        const task = taskList.tasks.get(action.taskId);
        if (task == null) return;
        const reordered = [...taskList.tasks].filter(
          ([taskId]) => taskId !== action.taskId
        );
        reordered.splice(action.index, 0, [action.taskId, task]);
        taskList.tasks = new Map(reordered);
      });
      break;
    }

    case "setMode": {
      editTasks(world, playerId, id, taskList => {
        taskList.mode = action.mode;
      });
      break;
    }

    default:
      return checkExhausted(action);
  }
};
