import {
  applyWorldConfigUpdate,
  getWorldConfig,
  setWorldConfig,
  type ServerMessage,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import type { State } from "../state.ts";
import { showError, showPlayers } from "../ui/index.ts";

export const messageHandler = (state: State, message: ServerMessage): void => {
  switch (message.type) {
    case "init":
      state.playerId = message.id;
      state.serverOffset = message.time.now - Date.now() / 1e3;
      setWorldConfig(message.config);
      break;

    case "regions": {
      const [first, ...others] = state.world.applySnapshot(message.snapshot);
      for (const id of message.removed) state.world.entities.despawn(id);

      // Incomplete regions are dropped, to be sent again in full.
      if (first != null) {
        state.world.unloadRegions(new Set([first, ...others]));
        state.send({ type: "unload", ids: [first, ...others] });
      }
      break;
    }

    case "worldConfigUpdate":
      setWorldConfig(applyWorldConfigUpdate(getWorldConfig(), message.update));
      break;

    case "error":
      showError(message.error.type);
      break;

    case "players":
      showPlayers(message.players, state.playerId, state.hosting != null);
      break;

    default:
      return checkExhausted(message);
  }
};
