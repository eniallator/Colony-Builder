import { isInstance } from "deep-guards";

import type { ClientTransport } from "./types.ts";

const isArrayBuffer = isInstance(ArrayBuffer);

export const connectWebSocket = (host: string): ClientTransport => {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(`${protocol}://${host}`);
  socket.binaryType = "arraybuffer";

  return {
    send: bytes => {
      if (socket.readyState === WebSocket.OPEN) socket.send(bytes);
    },
    onMessage: listener => {
      socket.addEventListener("message", ({ data }) => {
        if (isArrayBuffer(data)) listener(new Uint8Array(data));
      });
    },
    onStatusChange: listener => {
      listener(
        socket.readyState === WebSocket.CONNECTING
          ? "connecting"
          : socket.readyState === WebSocket.OPEN
            ? "open"
            : "closed"
      );
      socket.addEventListener("open", () => {
        listener("open");
      });
      // An error always ends in a close.
      socket.addEventListener("close", () => {
        listener("closed");
      });
    },
    // The server is what saves, so there is nothing to wait for.
    close: () => {
      socket.close();
      return Promise.resolve();
    },
  };
};
