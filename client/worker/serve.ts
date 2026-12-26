import {
  createGame,
  type Game,
  type PlayerSession,
  type SaveStorage,
} from "@colony-builder/server-core";
import {
  advanceTime,
  defaultWorldConfig,
  getWorldConfig,
  type Time,
} from "@colony-builder/shared";
import { isInstance } from "deep-guards";
import { attemptAsync } from "niall-utils/core";

import { isWorkerRequest, type WorkerReply } from "./protocol.ts";

const isBytes = isInstance(Uint8Array);

export interface WorkerPort {
  postMessage: (
    message: Uint8Array<ArrayBuffer> | WorkerReply,
    transfer: ArrayBuffer[]
  ) => void;
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent) => Promise<void>
  ) => void;
  start: () => void;
}

export interface WorkerScope {
  addEventListener: (type: "connect", listener: (event: Event) => void) => void;
  close: () => void;
}

interface RunningGame {
  // Adds a player, of which there may be any number.
  connect: Game["connect"];
  save: Game["save"];
  stop: () => void;
}

// A game made and ticking.
const startGame = async (
  storage: SaveStorage,
  seed: string
): Promise<RunningGame> => {
  // Only a new world takes this, as a saved one keeps its own.
  const game = await createGame(storage, {
    ...defaultWorldConfig,
    generation: { ...defaultWorldConfig.generation, seed },
  });

  const time: Time = { start: 0, lastFrame: 0, now: 0, delta: 0 };
  let timer: number | undefined;
  const tick = () => {
    advanceTime(time, Date.now());
    game.tick(time);
    timer = setTimeout(tick, 1000 / getWorldConfig().time.tps);
  };
  tick();

  return {
    connect: game.connect,
    save: game.save,
    stop: () => {
      clearTimeout(timer);
    },
  };
};

/**
 * Lets one tab at a time play, running its world if it is saved here. The scope
 * closes once that tab leaves, so that each game starts afresh.
 */
export const serveGame = (
  scope: WorkerScope,
  storageFor: (worldId: string) => SaveStorage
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

    port.addEventListener("message", async ({ data }) => {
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
        running = attemptAsync(
          () => startGame(storageFor(world.id), world.seed),
          err => {
            console.error(err);
            reply({ type: "openFailed" });
            return undefined;
          }
        );
        session = running.then(game =>
          game?.connect(bytes => {
            port.postMessage(bytes, [bytes.buffer]);
          })
        );
      } else {
        if (port !== holder) return;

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
