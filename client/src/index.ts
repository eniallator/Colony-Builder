import {
  encClientMessage,
  encServerMessage,
  getWorldConfig,
  uuidV7,
  World,
  worldToRegionPos,
} from "@colony-builder/shared";
import { attemptAsync } from "niall-utils/core";
import { addListener, getElement } from "niall-utils/ui";

import { getClientConfig } from "./config/index.ts";
import { env } from "./env.ts";
import { recallRoom } from "./hosted-room.ts";
import { closeRoom, getCurrentRoom, lockRoom, openRoom } from "./hosting.ts";
import { playerIdFor, type PlayerScope } from "./identity.ts";
import {
  INITIAL_POINTER_DETAILS,
  pressControl,
  zoomBy,
  type Picking,
} from "./input/index.ts";
import { messageHandler } from "./message/handler.ts";
import { fromCanvasCoords } from "./render/camera.ts";
import { dismissClickHud, setupClickHud } from "./render/system/hud/index.ts";
import { hidePickingHud } from "./render/system/hud/picking-hud.ts";
import type { State } from "./state.ts";
import { clientSystems, type ClientSystemContext } from "./system.ts";
import {
  claimGame,
  connectWebSocket,
  joinRoom,
  type ClientTransport,
  type LocalTransport,
} from "./transport/index.ts";
import {
  buildDialog,
  createStateful,
  newWorldConfig,
  newWorldSeed,
  resetDialog,
  setupDialog,
  setupGameMenu,
  setupMenu,
  setupPlayers,
  setupRoom,
  setupSettings,
  setupTooltip,
  setupWorldMenu,
  showError,
  showMenu,
  showPlayers,
  showRoom,
  showScreen,
  type AppContext,
  type Dialog,
  type ErrorName,
  type GameChoice,
} from "./ui/index.ts";
import { setupUiScale } from "./ui/ui-textures.ts";
import { listWorlds, updateWorld } from "./worlds/index.ts";

interface Connected {
  transport: ClientTransport;
  // Who the player is known as there.
  scope: PlayerScope;
  // There if others can be let into the game from here.
  host?: Pick<LocalTransport, "addGuest" | "kick" | "configure">;
}

// A game played elsewhere, which holds this browser's claim until closed.
const alongside = (
  transport: ClientTransport,
  claim: ClientTransport
): ClientTransport => ({
  ...transport,
  close: async () => {
    await transport.close();
    await claim.close();
  },
});

// A connection to what was chosen, or else why there is none.
const connect = async (choice: GameChoice): Promise<Connected | ErrorName> => {
  if (choice.type === "world") {
    const { id, seed } = choice.world;
    const game = await claimGame({ id, config: newWorldConfig(seed) });
    return game == null
      ? "alreadyConnected"
      : { transport: game, scope: `world:${id}`, host: game };
  }

  const claim = await claimGame();
  if (claim == null) return "alreadyConnected";

  if (choice.type === "server") {
    const socket = connectWebSocket(choice.host);
    return {
      transport: alongside(socket, claim),
      scope: `server:${choice.host}`,
    };
  }

  const key =
    choice.type === "invite"
      ? { token: choice.token }
      : { code: choice.code, password: choice.password };
  const guest = await joinRoom(env.dispatchUrl, key);
  if (typeof guest === "string") {
    await claim.close();
    return guest;
  }
  return {
    transport: alongside(guest, claim),
    scope: `host:${guest.publicHostId}`,
  };
};

// Forgets all that is known of a game, ready to be told of it afresh.
const resetGame = (state: State): void => {
  state.world = new World({ trackChanges: false });
  state.worldId = uuidV7();
  delete state.playerId;
  delete state.serverOffset;
  state.camera = { center: [0, 0], zoom: getClientConfig().camera.initialZoom };
  state.picking.setValue(null);
  state.pointerDetails.setValue(INITIAL_POINTER_DETAILS);
  resetDialog();
  dismissClickHud();
  hidePickingHud();
  showPlayers([], undefined, false);
};

// Starts over on the chosen game.
export const startGame = async (
  state: State,
  choice: GameChoice
): Promise<void> => {
  showScreen("loading");
  const connected = await connect(choice);
  if (typeof connected === "string") {
    showError(connected);
    return;
  }
  const { transport, scope, host } = connected;
  if (choice.type === "world") {
    updateWorld(choice.world.id, { lastPlayed: Date.now() });
  }

  resetGame(state);
  state.transport = transport;

  delete state.hosting;
  if (choice.type === "world" && host != null) {
    const { addGuest, kick, configure } = host;
    state.hosting = {
      worldId: choice.world.id,
      addGuest,
      kick,
      configure,
      rooms: [],
      isOpening: false,
      isLocked: false,
    };
  }
  showRoom({ type: host != null ? "closed" : "unavailable" });
  // Only whoever runs the world may change its rules.
  getElement("#world-link").hidden = state.hosting == null;

  // Why the game has refused to carry on, if it has said.
  let isRefused = false;
  let isReconnecting = false;
  // Whatever arrives from a game which has been left is ignored.
  transport.onMessage(bytes => {
    const message = encServerMessage.decode(bytes);
    if (message == null || state.transport !== transport) return;

    if (message.type === "init") isReconnecting = false;
    else if (message.type === "error") {
      // The host may not yet have noticed that the old connection has gone.
      if (
        isReconnecting &&
        message.error.type === "alreadyConnected" &&
        transport.retry != null
      ) {
        transport.retry();
        return;
      }
      isRefused = true;
      transport.abandon?.();
    }
    messageHandler(state, message);
  });
  transport.onStatusChange(status => {
    if (state.transport !== transport) return;
    if (status === "closed" && !isRefused) showError("disconnected");
    if (status === "reconnecting") {
      isReconnecting = true;
      resetGame(state);
      showError("reconnecting");
    }
    if (status === "open") {
      const { character } = getClientConfig();
      state.send({ type: "join", playerId: playerIdFor(scope), character });
    }
  });
};

// Goes back to hosting what this tab was, if it was hosting.
export const resumeHosting = async (state: State): Promise<void> => {
  const room = recallRoom();
  const world = listWorlds().find(({ id }) => id === room?.worldId);
  if (room == null || world == null) return;

  await startGame(state, { type: "world", world });
  await openRoom(state, undefined, room);
};

/**
 * Leaves the game, if there is one, and returns to the menu once it is saved. A
 * room which is kept is left for its host to come back to.
 */
export const leaveGame = async (
  state: State,
  { keepRoom = false } = {}
): Promise<void> => {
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

    // Once saved, so that guests are only let go as the game ends.
    if (!keepRoom) closeRoom(state);
    delete state.hosting;
    showRoom({ type: "unavailable" });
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
  setupSettings();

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
  }, newWorldSeed);
  setupRoom({
    open: password => {
      void openRoom(state, password);
    },
    close: () => {
      closeRoom(state);
    },
    setLocked: isLocked => {
      lockRoom(state, isLocked);
    },
    setPassword: password => {
      getCurrentRoom(state.hosting)?.setPassword(password);
    },
    newInvite: () => {
      getCurrentRoom(state.hosting)?.newInvite();
    },
  });
  setupPlayers(id => {
    state.hosting?.kick(id);
  });
  setupWorldMenu(config => {
    state.hosting?.configure(config);
  });

  const leave = () => {
    void leaveGame(state);
  };
  addListener(getElement("#leave-btn"), "click", leave);
  addListener(getElement("#back-btn"), "click", leave);
  // Saves, and frees the game for another tab. A page which is going for good
  // may only be reloading.
  window.addEventListener("pagehide", ({ persisted }) => {
    void leaveGame(state, { keepRoom: !persisted });
  });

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

  keyboard.setOnDown(evt => {
    // Keys typed into a field are left alone.
    if (!(evt.target instanceof HTMLInputElement)) pressControl(evt, state);
  });

  // Zooming by nothing keeps the zoom within limits which have just changed.
  setupGameMenu(() => {
    zoomBy(state, 0);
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
