import type { ClientMessage, EntityId } from "@colony-builder/shared";
import { checkExhausted, raise } from "niall-utils/core";

import { handleProcessAction } from "../process/index.ts";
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

    case "taskAction": {
      handleTaskAction(state.world, playerId, message.id, message.action);
      break;
    }

    case "processAction": {
      handleProcessAction(
        state.world,
        message.processor,
        message.action,
        state.time.now
      );
      break;
    }

    default:
      return checkExhausted(message);
  }
};
