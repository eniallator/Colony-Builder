import {
  encClientMessage,
  encServerMessage,
  getDataConfig,
  hasDataConfig,
  World,
  worldToRegionPos,
} from "@colony-builder/shared";
import { clamp } from "niall-utils/math";
import { addListener } from "niall-utils/ui";
import { Vector } from "vectyped/classes";

import { INITIAL_POINTER_DETAILS, type Picking } from "./input/index.ts";
import { messageHandler } from "./message/handler.ts";
import { fromCanvasCoords } from "./render/camera.ts";
import type { State } from "./state.ts";
import { clientSystems, type ClientSystemContext } from "./system.ts";
import { connectLocal, connectWebSocket } from "./transport/index.ts";
import {
  buildDialog,
  createStateful,
  setupDialog,
  setupTooltip,
  showScreen,
  type AppContext,
  type Dialog,
} from "./ui/index.ts";
import { setupUiScale } from "./ui/ui-textures.ts";

const ZOOM_STEPS: Partial<Record<string, number>> = {
  Equal: 1,
  NumpadAdd: 1,
  Minus: -1,
  NumpadSubtract: -1,
};

/** Sets up the game and the page around it, and gives the state it starts with. */
export const init = ({ canvas, mouse, keyboard }: AppContext): State => {
  const transport = new URLSearchParams(location.search).has("singleplayer")
    ? connectLocal()
    : connectWebSocket();

  const state: State = {
    // Zoomed to the config's initial zoom once the server has sent it.
    camera: { center: Vector.zero(2), zoom: 0 },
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
  transport.onStatusChange(status => {
    if (status === "closed") showScreen("disconnected");
  });

  buildDialog();
  setupDialog(state);
  setupUiScale();
  setupTooltip();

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
    if (!hasDataConfig()) return;

    const { minZoom, maxZoom } = getDataConfig().camera;
    const step = ZOOM_STEPS[code] ?? 0;
    state.camera.zoom = clamp(state.camera.zoom + step, minZoom, maxZoom);
  });

  return state;
};

/** Steps the game and draws it, once for each frame. */
export const frame = (
  state: State,
  { canvas, ctx, time, mouse, keyboard }: AppContext
): void => {
  const { playerId, world, send } = state;
  const { unloadedSideLength } = getDataConfig().world;

  const playerPos =
    playerId != null ? world.entities.optGet(playerId, "position") : undefined;

  if (playerPos != null) {
    const [firstReg, ...otherRegs] = world.unloadOutside(
      ...worldToRegionPos(...playerPos.toArray()),
      unloadedSideLength
    );
    if (firstReg != null) {
      send({ type: "unload", ids: [firstReg, ...otherRegs] });
    }

    const [firstEnt, ...otherEnts] = world.unloadEntitiesOutside(
      ...worldToRegionPos(...playerPos.toArray()),
      unloadedSideLength
    );
    if (firstEnt != null) {
      send({ type: "unloadEntities", ids: [firstEnt, ...otherEnts] });
    }
  }

  const systemCtx: ClientSystemContext = {
    ...state,
    time,
    canvas,
    ctx,
    mouse,
    keyboard,
  };

  for (const system of clientSystems) system(systemCtx);
};
