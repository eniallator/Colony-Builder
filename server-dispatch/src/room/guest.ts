// Joining a room, and what a guest may then do.
import {
  unsafeRawPassword,
  unsafeRoomCode,
  type RoomCode,
} from "@colony-builder/shared";

import { hashToken, isPassword } from "../secrets.ts";
import type { Room } from "../store/index.ts";
import { introduce, reintroduce } from "./introduce.ts";
import type { Member, Request, RoomConnection, Services } from "./types.ts";

type JoinRequest = Request<"join"> | Request<"joinInvite">;

// The connection's place as a guest in the room.
const guestOf = (
  services: Services,
  { id, send, fail }: RoomConnection,
  code: RoomCode
): Member => {
  const { store, broker } = services;

  // The room, while the connection is still a guest in it.
  const mine = async (): Promise<Room | undefined> => {
    const room = await store.get(code);
    return room != null && (await store.isGuest(code, id)) ? room : undefined;
  };

  return {
    handle: async request => {
      const room = await mine();
      if (request.type === "signal") {
        if (room != null) {
          const { data } = request;
          await broker.publish(room.hostConnectionId, {
            type: "signal",
            from: id,
            data,
          });
        }
      } else if (request.type !== "rejoin") {
        fail("badMessage");
      } else if (room == null) {
        send({ type: "closed" });
      } else if (room.isHostAway) {
        send({ type: "hostAway" });
      } else {
        await reintroduce(services, room.hostConnectionId, id);
      }
    },
    leave: async () => {
      const room = await mine();
      if (room == null) return;

      await store.removeGuest(code, id);
      await broker.publish(room.hostConnectionId, { type: "guestLeft", id });
    },
  };
};

// The room asked for, if what was given lets them into it.
const admittedTo = async (
  { store }: Services,
  request: JoinRequest
): Promise<Room | undefined> => {
  if (request.type === "joinInvite") {
    return store.findByInvite(hashToken(request.token));
  }
  const code = unsafeRoomCode(request.code.trim().toUpperCase());
  const room = await store.get(code);
  if (room?.passwordHash == null) return room;

  const given = request.password ?? unsafeRawPassword("");
  return (await isPassword(given, room.passwordHash)) ? room : undefined;
};

export const joinRoom = async (
  services: Services,
  connection: RoomConnection,
  request: JoinRequest
): Promise<void> => {
  const { store, limiter, ice } = services;
  const { id, address, send, fail, enter } = connection;
  if (!(await limiter.take(address))) {
    fail("rateLimited");
    return;
  }
  const room = await admittedTo(services, request);
  if (room == null) {
    fail("refused");
    return;
  }
  await limiter.give(address);
  if (room.version !== request.version) {
    fail("versionMismatch");
    return;
  }

  // Said only to whoever could otherwise have got in.
  if (room.isLocked) {
    fail("locked");
    return;
  }
  if (room.isHostAway) {
    fail("hostAway");
    return;
  }

  enter(guestOf(services, connection, room.code));
  await store.addGuest(room.code, id);
  // The host hears of them before anything they go on to send.
  await introduce(services, room.hostConnectionId, id);
  send({
    type: "joined",
    iceServers: await ice.issue(id),
    publicHostId: room.publicHostId,
  });
};
