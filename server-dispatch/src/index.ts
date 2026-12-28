import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { WebSocketServer } from "ws";

import { memoryBroker } from "./broker/index.ts";
import { readConfig } from "./config.ts";
import { sharedSecretIce } from "./ice.ts";
import { createSession, type Services } from "./session.ts";
import { memoryLimiter, memoryRoomStore } from "./store/index.ts";

const config = readConfig(process.env);

// Swapping these is all it takes to keep rooms elsewhere.
const services: Services = {
  store: memoryRoomStore(config.roomTtlMs),
  broker: memoryBroker(),
  limiter: memoryLimiter(config.joinAttempts, config.joinWindowMs),
  ice: sharedSecretIce(config.stunUrls, config.turn),
  codeLength: config.codeLength,
  roomTtlMs: config.roomTtlMs,
};

// A trusted proxy adds where it heard from to the end of what it was told.
const addressOf = ({ headers, socket }: IncomingMessage): string => {
  const forwarded = config.trustProxy
    ? String(headers["x-forwarded-for"] ?? "")
        .split(",")
        .at(-1)
        ?.trim()
    : "";
  return forwarded || (socket.remoteAddress ?? "");
};

const server = new WebSocketServer({
  port: config.port,
  maxPayload: config.maxMessageBytes,
});

server.on("connection", (socket, request) => {
  // The socket closes itself, and an error nothing hears ends the process.
  socket.on("error", console.error);

  const session = createSession(services, {
    id: randomUUID(),
    address: addressOf(request),
    send: message => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify(message));
      }
    },
  });

  // A connection which has silently gone would otherwise hold its room.
  let isThere = true;
  const heartbeat = setInterval(() => {
    if (!isThere) {
      socket.terminate();
      return;
    }
    isThere = false;
    socket.ping();
  }, config.heartbeatMs);
  socket.on("pong", () => {
    isThere = true;
  });

  socket.on("message", data => {
    const bytes = Array.isArray(data)
      ? Buffer.concat(data)
      : Buffer.from(new Uint8Array(data));
    void session.receive(bytes.toString("utf8"));
  });

  socket.on("close", () => {
    clearInterval(heartbeat);
    void session.close();
  });
});
