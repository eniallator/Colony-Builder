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
import { attempt, attemptAsync } from "niall-utils/core";
import { clamp } from "niall-utils/math";
import { addListener, getElement } from "niall-utils/ui";

import {
  defaultClientConfig,
  encClientConfig,
  getClientConfig,
  setClientConfig,
} from "./config/index.ts";
import { INITIAL_POINTER_DETAILS, type Picking } from "./input/index.ts";
import { messageHandler } from "./message/handler.ts";
import { fromCanvasCoords } from "./render/camera.ts";
import { dismissClickHud, setupClickHud } from "./render/system/hud/index.ts";
import { hidePickingHud } from "./render/system/hud/picking-hud.ts";
import type { State } from "./state.ts";
import { clientSystems, type ClientSystemContext } from "./system.ts";
import {
  claimGame,
  connectWebSocket,
  type ClientTransport,
} from "./transport/index.ts";
import {
  buildDialog,
  createStateful,
  resetDialog,
  setupDialog,
  setupMenu,
  setupTooltip,
  showError,
  showMenu,
  showScreen,
  type AppContext,
  type Dialog,
  type GameChoice,
} from "./ui/index.ts";
import { setupUiScale } from "./ui/ui-textures.ts";
import { updateWorld } from "./worlds/index.ts";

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

// A connection to what was chosen, unless another tab is playing.
const connect = async (
  choice: GameChoice
): Promise<ClientTransport | undefined> => {
  if (choice.type === "world") {
    const { id, seed } = choice.world;
    return claimGame({ id, seed });
  }

  const claim = await claimGame();
  if (claim == null) return undefined;

  const socket = connectWebSocket(choice.host);
  return {
    ...socket,
    close: async () => {
      await socket.close();
      await claim.close();
    },
  };
};

// Starts over on the chosen game.
export const startGame = async (
  state: State,
  choice: GameChoice
): Promise<void> => {
  showScreen("loading");
  const transport = await connect(choice);
  if (transport == null) {
    showError("alreadyConnected");
    return;
  }
  if (choice.type === "world") {
    updateWorld(choice.world.id, { lastPlayed: Date.now() });
  }

  state.world = new World({ trackChanges: false });
  state.worldId = uuidV7();
  state.transport = transport;
  delete state.playerId;
  delete state.serverOffset;
  state.camera = { center: [0, 0], zoom: getClientConfig().camera.initialZoom };
  state.picking.setValue(null);
  state.pointerDetails.setValue(INITIAL_POINTER_DETAILS);

  // Whatever arrives from a game which has been left is ignored.
  transport.onMessage(bytes => {
    const message = encServerMessage.decode(bytes);
    if (message != null && state.transport === transport) {
      messageHandler(state, message);
    }
  });
  transport.onStatusChange(status => {
    if (state.transport !== transport) return;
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
};

// Leaves the game, if there is one, and returns to the menu once it is saved.
export const leaveGame = async (state: State): Promise<void> => {
  const { transport } = state;
  if (transport != null) {
    // Taken first, so that closing isn't reported as losing the connection.
    delete state.transport;
    const isClosed = await attemptAsync(
      async () => {
        await transport.close();
        return true;
      },
      error => {
        console.error(error);
        return false;
      }
    );
    if (!isClosed) {
      state.transport = transport;
      showError("saveFailed");
      return;
    }

    delete state.playerId;
    state.picking.setValue(null);
    resetDialog();
    dismissClickHud();
    hidePickingHud();
  }
  showMenu();
};

// Sets up the page, and gives the state its games are played in.
export const init = ({ canvas, mouse, keyboard }: AppContext): State => {
  const storedConfig = localStorage.getItem(CLIENT_CONFIG_KEY);
  const savedConfig =
    storedConfig != null
      ? attempt(() => JSON.parse(storedConfig) as unknown)
      : null;
  setClientConfig(
    encClientConfig.guard(savedConfig) ? savedConfig : defaultClientConfig
  );

  // One state for the life of the page, which each game starts over.
  const state: State = {
    camera: { center: [0, 0], zoom: getClientConfig().camera.initialZoom },
    world: new World({ trackChanges: false }),
    dialog: createStateful<Dialog | null>(null),
    picking: createStateful<Picking | null>(null),
    pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
    send: message => {
      state.transport?.send(encClientMessage.encode(message));
    },
  };

  buildDialog();
  setupDialog(state);
  setupClickHud();
  setupUiScale();
  setupTooltip();
  setupMenu(choice => {
    void startGame(state, choice);
  });

  const leave = () => {
    void leaveGame(state);
  };
  addListener(getElement("#leave-btn"), "click", leave);
  addListener(getElement("#back-btn"), "click", leave);
  // Saves, and frees the game for another tab.
  window.addEventListener("pagehide", leave);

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
