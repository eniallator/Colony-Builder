import {
  addTasks,
  cleanTask,
  type ClientMessage,
  type EntityId,
  type TaskId,
  type TaskList,
  type World,
} from "@colony-builder/shared";
import { checkExhausted, raise } from "niall-utils/core";

import type { State } from "../state.ts";
import { isValidTask } from "../task/index.ts";

/** The id of the task being worked on, if any. */
const activeTaskId = ({ enabled, tasks }: TaskList): TaskId | undefined => {
  const [first] = tasks.keys();
  return enabled ? first : undefined;
};

/**
 * Makes `edit` to the task list of `id`, if the player may: they manage their
 * own tasks and any robot's, never another player's.
 */
const editTasks = (
  world: World,
  playerId: EntityId,
  id: EntityId,
  edit: (taskList: TaskList) => void
): void => {
  const taskList = world.entities.optGet(id, "taskList");
  const hasPermission =
    id === playerId || world.entities.optGet(id, "type") !== "player";
  if (taskList == null || !hasPermission) return;

  const before = activeTaskId(taskList);
  edit(taskList);

  if (before != null && before !== activeTaskId(taskList)) {
    // The entity stops walking towards it, and it loses its progress.
    world.entities.delete(id, "destination");
    const task = taskList.tasks.get(before);
    if (task != null) taskList.tasks.set(before, cleanTask(task));
  }
  world.entities.add(id, "taskList", taskList);
};

export const messageHandler = (
  state: State,
  playerId: EntityId,
  message: ClientMessage
): void => {
  switch (message.type) {
    case "unload": {
      const playerState =
        state.players.get(playerId) ??
        raise(new Error(`Player ${playerId} not found`));

      playerState.loadedRegions = playerState.loadedRegions.difference(
        new Set(message.ids)
      );
      break;
    }

    case "unloadEntities": {
      const playerState =
        state.players.get(playerId) ??
        raise(new Error(`Player ${playerId} not found`));

      playerState.loadedEntities = playerState.loadedEntities.difference(
        new Set(message.ids)
      );
      break;
    }

    case "move": {
      state.world.entities.add(playerId, "destination", message.position);
      state.world.entities.get(playerId, "taskList").tasks.clear();
      break;
    }

    case "addTasks": {
      editTasks(state.world, playerId, message.id, taskList => {
        // Players drop nothing, so a task to gather one is never valid.
        // Progress is the server's to say, so end times are dropped.
        const accepted = message.tasks
          .filter(
            task =>
              isValidTask(state.world, task) &&
              !(task.type === "gatherEntity" && task.id === message.id)
          )
          .map(cleanTask);
        // A player only works on their latest order.
        if (message.id === playerId && accepted.length > 0) {
          taskList.tasks.clear();
        }
        addTasks(taskList, accepted);
      });
      break;
    }

    case "removeTasks": {
      editTasks(state.world, playerId, message.id, taskList => {
        for (const taskId of message.ids) taskList.tasks.delete(taskId);
      });
      break;
    }

    case "reorderTask": {
      editTasks(state.world, playerId, message.id, taskList => {
        const task = taskList.tasks.get(message.taskId);
        if (task == null) return;
        const reordered = [...taskList.tasks].filter(
          ([taskId]) => taskId !== message.taskId
        );
        reordered.splice(message.index, 0, [message.taskId, task]);
        taskList.tasks = new Map(reordered);
      });
      break;
    }

    case "repeatTasks": {
      editTasks(state.world, playerId, message.id, taskList => {
        taskList.repeat = message.repeat;
      });
      break;
    }

    case "enableTasks": {
      editTasks(state.world, playerId, message.id, taskList => {
        taskList.enabled = message.enabled;
      });
      break;
    }

    default:
      return checkExhausted(message);
  }
};
