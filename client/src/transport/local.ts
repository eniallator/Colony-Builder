import {
  worldConfigUpdateOf,
  type EntityId,
  type WorldConfigUpdate,
} from "@colony-builder/shared";
import { isInstance } from "deep-guards";

import {
  isWorkerReply,
  type WorkerReply,
  type WorkerRequest,
  type WorldToOpen,
} from "../../worker/protocol.ts";
import type { ClientTransport } from "./types.ts";

const isBytes = isInstance(Uint8Array);

// The browser's one game worker, shared by every tab.
const connectWorker = () => {
  const worker = new SharedWorker(
    new URL("../../worker/index.ts", import.meta.url),
    { name: "game-worker" }
  );
  const { port } = worker;
  port.start();

  return {
    worker,
    port,
    // Sends a request, resolving with the next reply to come back.
    request: (message: WorkerRequest): Promise<WorkerReply> =>
      new Promise(resolve => {
        const onReply = ({ data }: MessageEvent) => {
          if (!isWorkerReply(data)) return;

          port.removeEventListener("message", onReply);
          resolve(data);
        };
        port.addEventListener("message", onReply);
        port.postMessage(message);
      }),
  };
};

// Which world is being played in some tab, if any.
export const openWorldId = async (): Promise<string | undefined> => {
  const { port, request } = connectWorker();
  const reply = await request({ type: "query" });
  port.close();
  return reply.type === "status" ? reply.worldId : undefined;
};

export interface LocalTransport extends ClientTransport {
  // Has the game serve another player over the port.
  addGuest: (port: MessagePort) => void;
  // Removes another player from the game.
  kick: (id: EntityId) => void;
  // Changes the config of the world being played.
  configure: (update: WorldConfigUpdate) => void;
}

/**
 * Claims the browser's one game for this tab, or gives nothing if another has
 * it. The worker runs `world`; with none, this only holds the claim.
 */
export const claimGame = async (
  world?: WorldToOpen
): Promise<LocalTransport | undefined> => {
  const { worker, port, request } = connectWorker();
  let hasFailed = false;
  // Listening before asking, as the failure can follow the claim at once.
  port.addEventListener("message", ({ data }) => {
    if (isWorkerReply(data) && data.type === "openFailed") hasFailed = true;
  });

  const claim = await request({ type: "open", world });
  if (claim.type !== "claimed") {
    port.close();
    return undefined;
  }

  return {
    addGuest: guest => {
      const message: WorkerRequest = { type: "guest" };
      port.postMessage(message, [guest]);
    },
    kick: id => {
      const message: WorkerRequest = { type: "kick", id };
      port.postMessage(message);
    },
    configure: update => {
      // The worker takes the changeable values and nothing besides.
      const message: WorkerRequest = {
        type: "configure",
        update: worldConfigUpdateOf(update),
      };
      port.postMessage(message);
    },
    send: bytes => {
      port.postMessage(bytes, [bytes.buffer]);
    },
    onMessage: listener => {
      port.addEventListener("message", ({ data }) => {
        if (isBytes(data)) listener(data);
      });
    },
    // A worker is there from the start, and one which fails is gone, as a
    // closed socket is.
    onStatusChange: listener => {
      const closed = () => {
        listener("closed");
      };
      listener(hasFailed ? "closed" : "open");
      worker.addEventListener("error", closed);
      port.addEventListener("message", ({ data }) => {
        if (isWorkerReply(data) && data.type === "openFailed") closed();
      });
    },
    close: async () => {
      const reply = await request({ type: "close" });
      if (reply.type === "saveFailed") {
        throw new Error("The world could not be saved");
      }
      port.close();
    },
  };
};
