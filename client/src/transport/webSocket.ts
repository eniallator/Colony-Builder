import { SOCKET_PORT } from "@colony-builder/shared";
import { isInstance } from "deep-guards";

import type { ClientTransport } from "./types.ts";

const isArrayBuffer = isInstance(ArrayBuffer);

export const connectWebSocket = (): ClientTransport => {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  const socket = new WebSocket(
    `${protocol}://${location.hostname}:${SOCKET_PORT}`
  );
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
  };
};
