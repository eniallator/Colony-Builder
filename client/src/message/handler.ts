import { setDataConfig, type ServerMessage } from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import type { State } from "../state.ts";
import { showError } from "../ui/index.ts";

export const messageHandler = (state: State, message: ServerMessage): void => {
  switch (message.type) {
    case "init":
      state.playerId = message.id;
      state.serverOffset = message.time.now - Date.now() / 1000;
      setDataConfig(message.config);
      state.camera.zoom = message.config.camera.initialZoom;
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

    case "error":
      showError(message.error.type);
      break;

    default:
      return checkExhausted(message);
  }
};
