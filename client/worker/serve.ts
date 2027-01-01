import {
  createGame,
  type Game,
  type PlayerSession,
  type SaveStorage,
} from "@little-foundry/server-core";
import {
  advanceTime,
  encServerMessage,
  getWorldConfig,
  type FlatColours,
  type Time,
  type WorldConfig,
} from "@little-foundry/shared";
import { isInstance } from "deep-guards";
import { attemptAsync } from "niall-utils/core";

import {
  isGuestRequest,
  isWorkerRequest,
  type GuestReply,
  type WorkerReply,
} from "./protocol.ts";

const isBytes = isInstance(Uint8Array);

export interface WorkerPort {
  postMessage: (
    message: Uint8Array<ArrayBuffer> | WorkerReply | GuestReply,
    transfer: ArrayBuffer[]
  ) => void;
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent) => Promise<void>
  ) => void;
  start: () => void;
  close: () => void;
}

export interface WorkerScope {
  addEventListener: (type: "connect", listener: (event: Event) => void) => void;
  close: () => void;
}

interface RunningGame extends Game {
  // Stops it ticking.
  stop: () => void;
}

// A game made and ticking.
const startGame = async (
  storage: SaveStorage,
  config: WorldConfig,
  colours: FlatColours | undefined
): Promise<RunningGame> => {
  // Only a new world takes this, as a saved one keeps its own.
  const game = await createGame(storage, config, colours);

  const time: Time = { start: 0, lastFrame: 0, now: 0, delta: 0 };
  let timer: number | undefined;
  const tick = () => {
    advanceTime(time, Date.now());
    game.tick(time);
    timer = setTimeout(tick, 1e3 / getWorldConfig().time.tps);
  };
  tick();

  return {
    ...game,
    stop: () => {
      clearTimeout(timer);
    },
  };
};

// Hands what the game sends over to the other end of the port.
const sendTo =
  (port: WorkerPort) =>
  (bytes: Uint8Array<ArrayBuffer>): void => {
    port.postMessage(bytes, [bytes.buffer]);
  };

// Plays for a guest, whose messages are carried over `port`.
const serveGuest = (
  port: WorkerPort,
  running: Promise<RunningGame | undefined>
): void => {
  const drop = (reason: GuestReply["reason"]) => {
    port.postMessage({ type: "dropped", reason }, []);
    port.close();
  };
  const session = running.then(game => {
    if (game == null) {
      drop("noGame");
      return undefined;
    }
    const made = game.connect(sendTo(port), () => {
      made?.disconnect();
      drop("kicked");
    });
    if (made == null) {
      // Says why, before the connection goes.
      sendTo(port)(
        encServerMessage.encode({
          type: "error",
          error: { type: "serverFull" },
        })
      );
      drop("full");
    }
    return made;
  });

  port.addEventListener("message", async ({ data }) => {
    const player = await session;
    if (player == null) return;

    if (isGuestRequest(data)) {
      player.disconnect();
      port.close();
    } else if (isBytes(data) && !player.receive(data)) {
      player.disconnect();
      drop("badMessage");
    }
  });
  port.start();
};

/**
 * Lets one tab at a time play, running its world if it is saved here. The scope
 * closes once that tab leaves, so that each game starts afresh.
 */
export const serveGame = (
  scope: WorkerScope,
  storageFor: (worldId: string) => SaveStorage,
  loadColours: () => Promise<FlatColours | undefined>
): void => {
  let holder: WorkerPort | undefined;
  let worldId: string | undefined;
  // The holder's game, or nothing if it has none here.
  let running: Promise<RunningGame | undefined> | undefined;

  const servePort = (port: WorkerPort): void => {
    let session: Promise<PlayerSession | undefined> | undefined;
    const reply = (message: WorkerReply) => {
      port.postMessage(message, []);
    };

    port.addEventListener("message", async ({ data, ports }) => {
      if (isBytes(data)) {
        (await session)?.receive(data);
      } else if (!isWorkerRequest(data)) {
        return;
      } else if (data.type === "query") {
        reply({ type: "status", worldId });
      } else if (data.type === "open") {
        if (holder != null) {
          reply({ type: "refused" });
          return;
        }
        holder = port;
        reply({ type: "claimed" });

        const { world } = data;
        if (world == null) return;

        worldId = world.id;
        const colours = loadColours();
        running = attemptAsync(
          async () =>
            startGame(storageFor(world.id), world.config, await colours),
          err => {
            console.error(err);
            reply({ type: "openFailed" });
            return undefined;
          }
        );
        session = running.then(game => game?.connect(sendTo(port)));
      } else if (port !== holder) {
        return;
      } else if (data.type === "guest") {
        for (const guest of ports) {
          serveGuest(guest, running ?? Promise.resolve(undefined));
        }
      } else if (data.type === "kick") {
        (await running)?.kick(data.id);
      } else if (data.type === "configure") {
        // The change stands, even if it could not be saved.
        await (
          await running
        )
          ?.configure(data.update)
          .catch((error: unknown) => {
            console.error(error);
          });
      } else {
        const game = await running;
        if (game != null) {
          try {
            await game.save();
          } catch (error: unknown) {
            console.error(error);
            reply({ type: "saveFailed" });
            return;
          }
          game.stop();
        }
        reply({ type: "closed" });
        scope.close();
      }
    });
    port.start();
  };

  scope.addEventListener("connect", event => {
    if (event instanceof MessageEvent) event.ports.forEach(servePort);
  });
};
