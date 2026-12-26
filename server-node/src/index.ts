import { fileURLToPath } from "node:url";
import { createGame } from "@colony-builder/server-core";
import { advanceTime, getWorldConfig, type Time } from "@colony-builder/shared";
import { WebSocketServer } from "ws";

import { fileStorage } from "./storage.ts";

// The most bytes a client may send in one message.
const MAX_MESSAGE_BYTES = 64 * 1024;

// The most players connected at once.
const MAX_CONNECTIONS = 32;

const game = await createGame(
  fileStorage(fileURLToPath(new URL("../save", import.meta.url)))
);
const server = new WebSocketServer({
  port: Number(process.env["PORT"] ?? "") || 8080,
  maxPayload: MAX_MESSAGE_BYTES,
  // Messages too small to be worth it are sent as they are.
  perMessageDeflate: { threshold: 128, zlibDeflateOptions: { level: 1 } },
});

let connections = 0;

server.on("connection", socket => {
  // The socket closes itself, and an error nothing hears ends the process.
  socket.on("error", console.error);

  // 1013 is "try again later".
  if (connections >= MAX_CONNECTIONS) {
    socket.close(1013, "Server full");
    return;
  }
  connections++;

  const session = game.connect(bytes => {
    if (socket.readyState === socket.OPEN) socket.send(bytes);
  });

  socket.on("message", data => {
    // One client's bad message must not end the server.
    try {
      session.receive(
        Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data)
      );
    } catch (error: unknown) {
      console.error(error);
      // 1011 is "internal error".
      socket.close(1011, "Could not handle message");
    }
  });

  socket.on("close", () => {
    connections--;
    session.disconnect();
  });
});

const time: Time = { start: 0, lastFrame: 0, now: 0, delta: 0 };
const tick = () => {
  advanceTime(time, Date.now());
  game.tick(time);
  setTimeout(tick, 1000 / getWorldConfig().time.tps);
};
tick();

// The game is saved before the server ends.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    void game
      .save()
      .catch((error: unknown) => {
        console.error(error);
      })
      .finally(() => process.exit());
  });
}
