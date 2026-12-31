import { fileURLToPath } from "node:url";
import { createGame } from "@colony-builder/server-core";
import {
  advanceTime,
  getWorldConfig,
  MAX_MESSAGE_BYTES,
  type Time,
} from "@colony-builder/shared";
import { WebSocketServer } from "ws";

import { loadColours } from "./colours.ts";
import { env } from "./env.ts";
import { fileStorage } from "./storage.ts";

const game = await createGame(
  fileStorage(fileURLToPath(new URL("../save", import.meta.url))),
  // A new world starts on the game's own config.
  undefined,
  await loadColours()
);
const server = new WebSocketServer({
  port: env.port,
  maxPayload: MAX_MESSAGE_BYTES,
  // Messages too small to be worth it are sent as they are.
  perMessageDeflate: { threshold: 128, zlibDeflateOptions: { level: 1 } },
});

server.on("connection", socket => {
  // The socket closes itself, and an error nothing hears ends the process.
  socket.on("error", console.error);

  const session = game.connect(bytes => {
    if (socket.readyState === socket.OPEN) socket.send(bytes);
  });
  // 1013 is "try again later".
  if (session == null) {
    socket.close(1013, "Server full");
    return;
  }

  socket.on("message", data => {
    const bytes = Array.isArray(data)
      ? Buffer.concat(data)
      : new Uint8Array(data);
    // 1011 is "internal error".
    if (!session.receive(bytes)) socket.close(1011, "Could not handle message");
  });

  socket.on("close", () => {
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
