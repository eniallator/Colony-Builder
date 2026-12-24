import type {
  ClientMessage,
  EntityId,
  JoinMessage,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import type { State } from "../state.ts";
import { handleTaskAction } from "../task/index.ts";

export const messageHandler = (
  state: State,
  playerId: EntityId,
  message: Exclude<ClientMessage, JoinMessage>
): void => {
  switch (message.type) {
    case "unload": {
      // A player who has gone has nothing to unload.
      const playerState = state.players.get(playerId);
      if (playerState == null) break;
      playerState.loadedRegions = playerState.loadedRegions.difference(
        new Set(message.ids)
      );
      break;
    }

    case "move": {
      // A player who has gone can't be moved.
      const taskList = state.world.entities.optGet(playerId, "taskList");
      if (taskList == null) break;
      state.world.entities.add(playerId, "destination", message.position);
      taskList.tasks.clear();
      state.world.entities.add(playerId, "taskList", taskList);
      break;
    }

    case "taskAction": {
      handleTaskAction(state.world, playerId, message.id, message.action);
      break;
    }

    default:
      return checkExhausted(message);
  }
};
