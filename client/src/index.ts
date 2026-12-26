import {
  encClientMessage,
  encPlayerId,
  encServerMessage,
  getWorldConfig,
  uuidV7,
  World,
  worldToRegionPos,
  type PlayerId,
} from "@colony-builder/shared";
import { attempt } from "niall-utils/core";
import { clamp } from "niall-utils/math";
import { addListener } from "niall-utils/ui";

import {
  defaultClientConfig,
  encClientConfig,
  getClientConfig,
  setClientConfig,
} from "./config/index.ts";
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
  showError,
  type AppContext,
  type Dialog,
} from "./ui/index.ts";
import { setupUiScale } from "./ui/ui-textures.ts";

// Where the browser keeps who its player is.
const PLAYER_ID_KEY = "player-id";

// Where the browser keeps its player's config.
const CLIENT_CONFIG_KEY = "client-config";

const ZOOM_STEPS: Partial<Record<string, number>> = {
  Equal: 1,
  NumpadAdd: 1,
  Minus: -1,
  NumpadSubtract: -1,
};

// Sets up the game and the page around it, and gives the state it starts with.
export const init = ({ canvas, mouse, keyboard }: AppContext): State => {
  const storedConfig = localStorage.getItem(CLIENT_CONFIG_KEY);
  const savedConfig =
    storedConfig != null
      ? attempt(() => JSON.parse(storedConfig) as unknown)
      : null;
  setClientConfig(
    encClientConfig.guard(savedConfig) ? savedConfig : defaultClientConfig
  );

  const transport = new URLSearchParams(location.search).has("singleplayer")
    ? connectLocal()
    : connectWebSocket();

  const state: State = {
    camera: { center: [0, 0], zoom: getClientConfig().camera.initialZoom },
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
    if (status === "closed") showError("disconnected");
    if (status === "open") {
      const stored = localStorage.getItem(PLAYER_ID_KEY);
      const playerId = encPlayerId.guard(stored)
        ? stored
        : (uuidV7() as PlayerId);
      localStorage.setItem(PLAYER_ID_KEY, playerId);
      state.send({ type: "join", playerId });
    }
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
    const { minZoom, maxZoom } = getClientConfig().camera;
    const step = ZOOM_STEPS[code] ?? 0;
    state.camera.zoom = clamp(state.camera.zoom + step, minZoom, maxZoom);
  });

  return state;
};

// Steps the game and draws it, once for each frame.
export const frame = (
  state: State,
  { canvas, ctx, time, mouse, keyboard }: AppContext
): void => {
  const { playerId, world, send } = state;
  const { simulatedSideLength, unloadedSideLength } = getWorldConfig().world;

  const playerPos =
    playerId != null ? world.entities.optGet(playerId, "position") : undefined;

  if (playerPos != null) {
    const regionPos = worldToRegionPos(playerPos);
    const [firstReg, ...otherRegs] = world.unloadOutside(
      regionPos,
      unloadedSideLength
    );
    if (firstReg != null) {
      send({ type: "unload", ids: [firstReg, ...otherRegs] });
    }

    // Any which have been moved out by the client itself.
    world.unloadEntitiesOutside(regionPos, unloadedSideLength);

    // Only what the server moves is to be predicted.
    world.simulateAround([playerPos], simulatedSideLength);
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
