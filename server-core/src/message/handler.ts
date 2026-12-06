import {
  addItemToInventory,
  addTasks,
  cleanTask,
  dropItem,
  getDataConfig,
  IDLE_PROCESS,
  pileAt,
  takeFromInventory,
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
const activeTaskId = ({ mode, tasks }: TaskList): TaskId | undefined => {
  const [first] = tasks.keys();
  return mode !== "rest" ? first : undefined;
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

    case "setTaskMode": {
      editTasks(state.world, playerId, message.id, taskList => {
        taskList.mode = message.mode;
      });
      break;
    }

    // One of an item goes down at the player's feet: into the pile on that tile,
    // or else onto the ground.
    case "dropItem": {
      const { world } = state;
      const inventory = world.entities.get(playerId, "inventory");
      const item = takeFromInventory(inventory, message.itemType, 1);
      if (item == null) break;
      world.entities.add(playerId, "inventory", inventory);

      const position = world.entities.get(playerId, "position");
      const pile = pileAt(world, position);
      if (pile == null) {
        dropItem(item, position, world, playerId);
      } else {
        const contents = world.entities.get(pile, "inventory");
        addItemToInventory(contents, item);
        world.entities.add(pile, "inventory", contents);
      }
      break;
    }

    // Work under way can't be swapped for another recipe.
    case "chooseRecipe": {
      const { world } = state;
      const { processor, recipe } = message;
      const type = world.entities.optGet(processor, "type");
      const process = world.entities.optGet(processor, "process");
      if (
        type != null &&
        process != null &&
        process.type !== "active" &&
        getDataConfig().processing.processors.get(type)?.has(recipe) === true
      ) {
        world.entities.add(processor, "process", { type: "queued", recipe });
      }
      break;
    }

    // What work was under way gives back its materials, on the ground.
    case "endProcess": {
      const { world } = state;
      const { processor } = message;
      const process = world.entities.optGet(processor, "process");
      if (process == null || process.type === "idle") break;

      if (process.type === "active") {
        const position = world.entities.get(processor, "position");
        const { recipes } = getDataConfig().processing;
        for (const item of recipes[process.recipe].inputs) {
          dropItem(item, position, world, processor);
        }
      }
      world.entities.add(processor, "process", IDLE_PROCESS);
      break;
    }

    default:
      return checkExhausted(message);
  }
};
