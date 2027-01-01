import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { unsafeConnectionId } from "@colony-builder/shared";
import { WebSocketServer } from "ws";

import { memoryBroker } from "./broker/index.ts";
import {
  CODE_LENGTH,
  HEARTBEAT_MS,
  HOST_GRACE_MS,
  JOIN_ATTEMPTS,
  JOIN_WINDOW_MS,
  MAX_SIGNAL_BYTES,
  ROOM_TTL_MS,
} from "./constants.ts";
import { env } from "./env.ts";
import { sharedSecretIce } from "./ice.ts";
import type { Services } from "./room/index.ts";
import { createSession } from "./session.ts";
import { memoryLimiter, memoryRoomStore } from "./store/index.ts";

// Swapping these is all it takes to keep rooms elsewhere.
const services: Services = {
  store: memoryRoomStore(ROOM_TTL_MS),
  broker: memoryBroker(),
  limiter: memoryLimiter(JOIN_ATTEMPTS, JOIN_WINDOW_MS),
  ice: sharedSecretIce(env.stunUrls, env.turn),
  codeLength: CODE_LENGTH,
  roomTtlMs: ROOM_TTL_MS,
  hostGraceMs: HOST_GRACE_MS,
};

// A trusted proxy adds where it heard from to the end of what it was told.
const addressOf = ({ headers, socket }: IncomingMessage): string => {
  const forwarded = env.trustProxy
    ? String(headers["x-forwarded-for"] ?? "")
        .split(",")
        .at(-1)
        ?.trim()
    : "";
  return forwarded || (socket.remoteAddress ?? "");
};

const server = new WebSocketServer({
  port: env.port,
  maxPayload: MAX_SIGNAL_BYTES,
});

server.on("connection", (socket, request) => {
  // The socket closes itself, and an error nothing hears ends the process.
  socket.on("error", console.error);

  const session = createSession(services, {
    id: unsafeConnectionId(randomUUID()),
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
  }, HEARTBEAT_MS);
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
