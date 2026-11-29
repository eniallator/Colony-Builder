import {
  encClientMessage,
  encServerMessage,
  MAX_DT,
  MAX_ZOOM,
  MIN_ZOOM,
  UNLOADED_SIDE_LENGTH,
  World,
  worldToRegionPos,
} from "@colony-builder/shared";
import { clamp } from "niall-utils/math";
import { addListener } from "niall-utils/ui";
import { Vector } from "vectyped";

import { messageHandler } from "./message/handler.ts";
import type { State } from "./state.ts";
import { clientSystems, type ClientSystem } from "./system.ts";
import { connectLocal, connectWebSocket } from "./transport/index.ts";
import { INITIAL_POINTER_DETAILS } from "./ui/clickable.ts";
import {
  appMethods,
  createStateful,
  fromCanvasCoords,
  setupDialog,
  setupInventoryDialog,
  setupRobotDialog,
  type Dialog,
  type Picking,
} from "./ui/index.ts";
import { setupUiScale } from "./ui/ui-textures.ts";

const ZOOM_STEPS: Partial<Record<string, number>> = {
  Equal: 1,
  NumpadAdd: 1,
  Minus: -1,
  NumpadSubtract: -1,
};

export const app = appMethods<State>({
  init: ({ canvas, mouse, keyboard }) => {
    const transport = new URLSearchParams(location.search).has("singleplayer")
      ? connectLocal()
      : connectWebSocket();

    const state: State = {
      camera: { center: Vector.zero(2), zoom: 2 },
      world: new World({ trackChanges: false }),
      dialog: createStateful<Dialog | null>(null),
      picking: createStateful<Picking | null>(null),
      pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
      send: message => {
        transport.send(encClientMessage.encode(message));
      },
    };

    transport.onMessage(bytes => {
      const message = encServerMessage.decode(bytes);
      if (message != null) messageHandler(state, message);
    });

    setupDialog(state.dialog);
    setupInventoryDialog(state);
    setupRobotDialog(state);
    setupUiScale();

    addListener(canvas, "contextmenu", evt => {
      evt.preventDefault();
    });

    mouse.setOnDown((evt, button) => {
      if (evt instanceof MouseEvent && button === "right") {
        const mouseWorldPos = fromCanvasCoords(canvas, state.camera, mouse.pos);
        state.send({ type: "move", position: mouseWorldPos });
        // Moving off gives up on picking.
        state.picking.setValue(null);
      }
    });

    keyboard.setOnDown(({ code }) => {
      const step = ZOOM_STEPS[code] ?? 0;
      state.camera.zoom = clamp(state.camera.zoom + step, MIN_ZOOM, MAX_ZOOM);
    });

    return state;
  },

  animationFrame: ({ getState, canvas, ctx, time, mouse, keyboard }) => {
    const { playerId, dialog, picking, world, camera, pointerDetails, send } =
      getState();
    const dt = Math.min(time.delta, MAX_DT);

    const playerPos =
      playerId != null
        ? world.entities.optGet(playerId, "position")
        : undefined;

    if (playerPos != null) {
      const regIds = world.unloadOutside(
        ...worldToRegionPos(...playerPos.toArray()),
        UNLOADED_SIDE_LENGTH
      );
      if (regIds.length > 0) send({ type: "unload", ids: regIds });

      const entIds = world.unloadEntitiesOutside(
        ...worldToRegionPos(...playerPos.toArray()),
        UNLOADED_SIDE_LENGTH
      );
      if (entIds.length > 0) send({ type: "unloadEntities", ids: entIds });
    }

    const systemCtx: Parameters<ClientSystem>[0] = {
      camera,
      playerId,
      dialog,
      picking,
      pointerDetails,
      send,
      time,
      canvas,
      ctx,
      world,
      dt,
      mouse,
      keyboard,
    };

    for (const system of clientSystems) system(systemCtx);
  },
});
