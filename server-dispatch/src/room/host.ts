// Making a room or taking one back, and what its host may then do.
import type { RawPassword, RoomCode } from "@colony-builder/shared";
import { raise } from "niall-utils/core";

import {
  hashPassword,
  hashToken,
  newCode,
  newToken,
  publicHostId,
} from "../secrets.ts";
import type { Room } from "../store/index.ts";
import { reintroduce } from "./introduce.ts";
import type { Member, Request, RoomConnection, Services } from "./types.ts";

// How many codes are tried before giving up on finding a free one.
const CODE_TRIES = 10;

// A room has no password if none, or an empty one, is given.
const hashOf = async (password: RawPassword | undefined) =>
  password != null && password !== "" ? hashPassword(password) : undefined;

// The connection's place as the host of the room, which it keeps alive.
const hostOf = (
  { store, broker, roomTtlMs, hostGraceMs }: Services,
  { id, send, fail, enter }: RoomConnection,
  code: RoomCode
): Member => {
  const keeper = setInterval(() => {
    store.keepAlive(code).catch((error: unknown) => {
      console.error(error);
    });
  }, roomTtlMs / 3);

  // The room, unless another connection has since taken it over.
  const mine = async (): Promise<Room | undefined> => {
    const room = await store.get(code);
    return room?.hostConnectionId === id ? room : undefined;
  };

  // Ends the room, telling whoever was in it.
  const end = async () => {
    const guests = await store.delete(code);
    await Promise.all(
      guests.map(guest => broker.publish(guest, { type: "closed" }))
    );
  };

  // Ends the room if its host has still not come back.
  const expire = async () => {
    if ((await mine())?.isHostAway === true) await end();
  };

  return {
    handle: async request => {
      const room = await mine();
      if (request.type === "signal") {
        const { to, data } = request;
        // Only ever to a guest it has been told of.
        if (room != null && to != null && (await store.isGuest(code, to))) {
          await broker.publish(to, { type: "signal", data });
        }
      } else if (room == null || request.type === "rejoin") {
        fail("badMessage");
      } else if (request.type === "lock") {
        await store.update(code, { isLocked: request.locked });
      } else if (request.type === "setPassword") {
        const passwordHash = await hashOf(request.password);
        await store.update(code, { passwordHash });
      } else if (request.type === "newInvite") {
        const token = newToken();
        await store.update(code, { inviteHash: hashToken(token) });
        send({ type: "invite", token });
      } else if (request.type === "closeRoom") {
        clearInterval(keeper);
        enter(undefined);
        await end();
      } else if (await store.isGuest(code, request.guest)) {
        await store.removeGuest(code, request.guest);
        await broker.publish(request.guest, { type: "closed" });
      }
    },
    // The room is held for a host who may only have reloaded.
    leave: async () => {
      clearInterval(keeper);
      if ((await mine()) == null) return;

      await store.update(code, { isHostAway: true });
      await store.keepAlive(code);
      const guests = await store.guestsOf(code);
      await Promise.all(
        guests.map(guest => broker.publish(guest, { type: "hostAway" }))
      );
      setTimeout(() => {
        expire().catch((error: unknown) => {
          console.error(error);
        });
      }, hostGraceMs);
    },
  };
};

export const createRoom = async (
  services: Services,
  connection: RoomConnection,
  { version, password, secret }: Request<"create">
): Promise<void> => {
  const { store, codeLength } = services;
  const token = newToken();
  const room = {
    hostConnectionId: connection.id,
    publicHostId: publicHostId(secret),
    version,
    passwordHash: await hashOf(password),
    inviteHash: hashToken(token),
    isLocked: false,
    isHostAway: false,
  };

  let code: RoomCode | undefined;
  for (let tries = 0; code == null && tries < CODE_TRIES; tries++) {
    const tried = newCode(codeLength);
    if (await store.create({ ...room, code: tried })) code = tried;
  }
  const made = code ?? raise(new Error("No room code is free"));

  connection.enter(hostOf(services, connection, made));
  connection.send({ type: "created", code: made, token });
};

// Gives a host back their room, and has each guest connect to them again.
export const reclaimRoom = async (
  services: Services,
  connection: RoomConnection,
  { version, code, secret }: Request<"reclaim">
): Promise<void> => {
  const { store } = services;
  const { id, send, fail, enter } = connection;
  const room = await store.get(code);
  if (room?.publicHostId !== publicHostId(secret)) {
    fail("refused");
    return;
  }
  if (room.version !== version) {
    fail("versionMismatch");
    return;
  }

  await store.update(code, { hostConnectionId: id, isHostAway: false });
  enter(hostOf(services, connection, code));
  send({ type: "reclaimed", isLocked: room.isLocked });
  for (const guest of await store.guestsOf(code)) {
    await reintroduce(services, id, guest);
  }
};
