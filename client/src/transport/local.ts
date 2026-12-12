import { isInstance } from "deep-guards";

import type { ClientTransport } from "./types.ts";

const isBytes = isInstance(Uint8Array);

export const connectLocal = (): ClientTransport => {
  const worker = new Worker(new URL("../../worker/index.ts", import.meta.url), {
    name: "game-worker",
  });

  return {
    send: bytes => {
      worker.postMessage(bytes, [bytes.buffer]);
    },
    onMessage: listener => {
      worker.addEventListener("message", ({ data }) => {
        if (isBytes(data)) listener(data);
      });
    },
    // A worker is there from the start, and one which fails is gone, as a
    // closed socket is.
    onStatusChange: listener => {
      listener("open");
      worker.addEventListener("error", () => {
        listener("closed");
      });
    },
  };
};
