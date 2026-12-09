import { createGame } from "@colony-builder/server-core";
import { getDataConfig, SOCKET_PORT } from "@colony-builder/shared";
import { WebSocketServer } from "ws";

/** The most bytes a client may send in one message. */
const MAX_MESSAGE_BYTES = 64 * 1024;

const game = createGame();
const server = new WebSocketServer({
  port: SOCKET_PORT,
  maxPayload: MAX_MESSAGE_BYTES,
  // Messages too small to be worth it are sent as they are.
  perMessageDeflate: { threshold: 128, zlibDeflateOptions: { level: 1 } },
});

server.on("connection", socket => {
  // The socket closes itself, and an error nothing hears ends the process.
  socket.on("error", console.error);

  const session = game.connect({
    send: bytes => {
      if (socket.readyState === socket.OPEN) socket.send(bytes);
    },
  });

  socket.on("message", data => {
    session.receive(
      Array.isArray(data) ? Buffer.concat(data) : new Uint8Array(data)
    );
  });

  socket.on("close", session.disconnect);
});

let last = Date.now();
const tick = () => {
  const now = Date.now();
  game.tick((now - last) / 1000);
  last = now;
  setTimeout(tick, 1000 / getDataConfig().time.tps);
};
tick();
