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

import { handleProcessAction } from "../process/index.ts";
import type { State } from "../state.ts";
import { isValidTask } from "../task/index.ts";

/** The id of the task being worked on, if any. */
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

export const messageHandler = (
  state: State,
  playerId: EntityId,
  message: ClientMessage
): void => {
  switch (message.type) {
    case "unload":
    case "unloadEntities": {
      const playerState =
        state.players.get(playerId) ??
        raise(new Error(`Player ${playerId} not found`));
      const ids = new Set<bigint | number>(message.ids);

      if (message.type === "unload") {
        playerState.loadedRegions = playerState.loadedRegions.difference(ids);
      } else {
        playerState.loadedEntities = playerState.loadedEntities.difference(ids);
      }
      break;
    }

    case "move": {
      state.world.entities.add(playerId, "destination", message.position);
      state.world.entities.get(playerId, "taskList").tasks.clear();
      break;
    }

    case "addTasks": {
      const { id, tasks, index } = message;
      // Drops made on the spot are over at once, so nothing needs starting over.
      const onTheSpot = tasks.every(
        task => task.type === "dropInventory" && task.target == null
      );
      editTasks(
        state.world,
        playerId,
        id,
        taskList => {
          // Progress is the server's to say, so end times are dropped.
          const accepted = tasks
            .filter(task => isValidTask(state.world, id, task))
            .map(cleanTask);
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

    case "setTaskMode": {
      editTasks(state.world, playerId, message.id, taskList => {
        taskList.mode = message.mode;
      });
      break;
    }

    case "processAction": {
      handleProcessAction(state.world, message.processor, message.action);
      break;
    }

    default:
      return checkExhausted(message);
  }
};
