import type { ClientMessage, EntityId } from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import type { State } from "../state.ts";
import { handleTaskAction } from "../task/index.ts";

export const messageHandler = (
  state: State,
  playerId: EntityId,
  message: ClientMessage
): void => {
  switch (message.type) {
    case "unload":
    case "unloadEntities": {
      // A player who has gone has nothing to unload.
      const playerState = state.players.get(playerId);
      if (playerState == null) break;
      const ids = new Set<bigint | number>(message.ids);

      if (message.type === "unload") {
        playerState.loadedRegions = playerState.loadedRegions.difference(ids);
        // Regions to send again are found by going through them all.
        playerState.cameraRegion = undefined;
      } else {
        playerState.loadedEntities = playerState.loadedEntities.difference(ids);
      }
      break;
    }

    case "move": {
      // A player who has gone can't be moved.
      const taskList = state.world.entities.optGet(playerId, "taskList");
      if (taskList == null) break;
      state.world.entities.add(playerId, "destination", message.position);
      taskList.tasks.clear();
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
