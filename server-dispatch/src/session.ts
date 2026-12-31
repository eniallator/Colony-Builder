// What one connection may do: host a room, or join one and reach its host.
import {
  isDispatchRequest,
  isRoomRequest,
  unsafeRawPassword,
  unsafeRoomCode,
  type ConnectionId,
  type DispatchError,
  type DispatchRequest,
  type RawPassword,
  type RoomCode,
  type RoomRequest,
} from "@colony-builder/shared";
import { attempt, raise } from "niall-utils/core";

import type { Broker, Deliver } from "./broker/index.ts";
import type { IceServerProvider } from "./ice.ts";
import {
  hashPassword,
  hashToken,
  isPassword,
  newCode,
  newToken,
  publicHostId,
} from "./secrets.ts";
import type { Limiter, Room, RoomStore } from "./store/index.ts";

// How many codes are tried before giving up on finding a free one.
const CODE_TRIES = 10;

export interface Services {
  store: RoomStore;
  broker: Broker;
  limiter: Limiter;
  ice: IceServerProvider;
  codeLength: number;
  roomTtlMs: number;
}

export interface Connection {
  id: ConnectionId;
  // Where it is from, which failed joins are counted against.
  address: string;
  send: Deliver;
}

export interface Session {
  receive: (text: string) => Promise<void>;
  close: () => Promise<void>;
}

type Request<T extends DispatchRequest["type"]> = Extract<
  DispatchRequest,
  { type: T }
>;

export const createSession = (
  { store, broker, limiter, ice, codeLength, roomTtlMs }: Services,
  { id, address, send }: Connection
): Session => {
  // The room this connection is in, and who hosts it.
  let held: { code: RoomCode; hostConnectionId: ConnectionId } | undefined;
  let keeper: NodeJS.Timeout | undefined;
  const fail = (error: DispatchError) => {
    send({ type: "error", error });
  };

  // A room has no password if none, or an empty one, is given.
  const hashOf = async (password: RawPassword | undefined) =>
    password != null && password !== "" ? hashPassword(password) : undefined;

  const create = async ({ version, password, secret }: Request<"create">) => {
    const token = newToken();
    const room = {
      hostConnectionId: id,
      publicHostId: publicHostId(secret),
      version,
      passwordHash: await hashOf(password),
      inviteHash: hashToken(token),
      isLocked: false,
    };

    let code: RoomCode | undefined;
    for (let tries = 0; code == null && tries < CODE_TRIES; tries++) {
      const tried = newCode(codeLength);
      if (await store.create({ ...room, code: tried })) code = tried;
    }
    const made = code ?? raise(new Error("No room code is free"));

    held = { code: made, hostConnectionId: id };
    keeper = setInterval(() => {
      store.keepAlive(made).catch((error: unknown) => {
        console.error(error);
      });
    }, roomTtlMs / 3);
    send({ type: "created", code: made, token });
  };

  // The room asked for, if what was given lets them into it.
  const admittedTo = async (
    request: Request<"join"> | Request<"joinInvite">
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

  const join = async (request: Request<"join"> | Request<"joinInvite">) => {
    if (!(await limiter.take(address))) {
      fail("rateLimited");
      return;
    }
    const room = await admittedTo(request);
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

    held = room;
    await store.addGuest(room.code, id);
    // The host hears of them before anything they go on to send.
    await broker.publish(room.hostConnectionId, {
      type: "guest",
      id,
      iceServers: await ice.issue(room.hostConnectionId),
    });
    send({
      type: "joined",
      iceServers: await ice.issue(id),
      publicHostId: room.publicHostId,
    });
  };

  // Changes the room, for its host alone.
  const manage = async (request: RoomRequest) => {
    if (held?.hostConnectionId !== id) {
      fail("badMessage");
    } else if (request.type === "lock") {
      await store.update(held.code, { isLocked: request.locked });
    } else if (request.type === "setPassword") {
      const passwordHash = await hashOf(request.password);
      await store.update(held.code, { passwordHash });
    } else {
      const token = newToken();
      await store.update(held.code, { inviteHash: hashToken(token) });
      send({ type: "invite", token });
    }
  };

  // Only ever between a host and a guest it has been told of.
  const relay = async ({ to, data }: Request<"signal">) => {
    if (held == null) {
      fail("badMessage");
    } else if (held.hostConnectionId !== id) {
      if (await store.isGuest(held.code, id)) {
        await broker.publish(held.hostConnectionId, {
          type: "signal",
          from: id,
          data,
        });
      }
    } else if (to != null && (await store.isGuest(held.code, to))) {
      await broker.publish(to, { type: "signal", data });
    }
  };

  const handle = async (text: string) => {
    const request = attempt<unknown>(() => JSON.parse(text));
    if (!isDispatchRequest(request)) {
      fail("badMessage");
    } else if (request.type === "signal") {
      await relay(request);
    } else if (isRoomRequest(request)) {
      await manage(request);
    } else if (held != null) {
      fail("alreadyInRoom");
    } else if (request.type === "create") {
      await create(request);
    } else {
      await join(request);
    }
  };

  const leave = async () => {
    clearInterval(keeper);
    if (held == null) return;

    if (held.hostConnectionId === id) {
      const guests = await store.delete(held.code);
      await Promise.all(
        guests.map(guest => broker.publish(guest, { type: "closed" }))
      );
    } else if (await store.isGuest(held.code, id)) {
      await store.removeGuest(held.code, id);
      await broker.publish(held.hostConnectionId, { type: "guestLeft", id });
    }
  };

  // Each thing is dealt with before the next is begun.
  const listening = broker.subscribe(id, send);
  let queue: Promise<unknown> = listening;
  const after = (task: () => Promise<void>): Promise<void> => {
    const done = queue.then(task).catch((error: unknown) => {
      console.error(error);
      fail("failed");
    });
    queue = done;
    return done;
  };

  return {
    receive: text => after(() => handle(text)),
    close: () =>
      after(async () => {
        const stop = await listening;
        await stop();
        await leave();
      }),
  };
};
