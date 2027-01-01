import type { ConnectionId, RoomCode } from "@colony-builder/shared";

import type { Limiter, Room, RoomStore } from "./types.ts";

interface Held {
  room: Room;
  guests: Set<ConnectionId>;
  expiresAt: number;
}

export const memoryRoomStore = (ttlMs: number): RoomStore => {
  const rooms = new Map<RoomCode, Held>();

  const find = (code: RoomCode): Held | undefined => {
    const held = rooms.get(code);
    if (held != null && held.expiresAt <= Date.now()) {
      rooms.delete(code);
      return undefined;
    }
    return held;
  };

  return {
    create: room => {
      // Rooms nobody has asked after are dropped here.
      for (const code of rooms.keys()) find(code);
      if (rooms.has(room.code)) return Promise.resolve(false);

      rooms.set(room.code, {
        room,
        guests: new Set(),
        expiresAt: Date.now() + ttlMs,
      });
      return Promise.resolve(true);
    },
    get: code => Promise.resolve(find(code)?.room),
    findByInvite: inviteHash =>
      Promise.resolve(
        [...rooms.keys()]
          .map(code => find(code)?.room)
          .find(room => room?.inviteHash === inviteHash)
      ),
    update: (code, changes) => {
      const held = find(code);
      if (held != null) held.room = { ...held.room, ...changes };
      return Promise.resolve();
    },
    keepAlive: code => {
      const held = find(code);
      if (held != null) held.expiresAt = Date.now() + ttlMs;
      return Promise.resolve();
    },
    delete: code => {
      const guests = [...(find(code)?.guests ?? [])];
      rooms.delete(code);
      return Promise.resolve(guests);
    },
    addGuest: (code, guestId) => {
      find(code)?.guests.add(guestId);
      return Promise.resolve();
    },
    removeGuest: (code, guestId) => {
      find(code)?.guests.delete(guestId);
      return Promise.resolve();
    },
    guestsOf: code => Promise.resolve([...(find(code)?.guests ?? [])]),
    isGuest: (code, guestId) =>
      Promise.resolve(find(code)?.guests.has(guestId) === true),
  };
};

export const memoryLimiter = (attempts: number, windowMs: number): Limiter => {
  const taken = new Map<string, { count: number; resetsAt: number }>();

  return {
    take: key => {
      const now = Date.now();
      for (const [other, { resetsAt }] of taken) {
        if (resetsAt <= now) taken.delete(other);
      }

      const window = taken.get(key) ?? { count: 0, resetsAt: now + windowMs };
      if (window.count >= attempts) return Promise.resolve(false);

      window.count++;
      taken.set(key, window);
      return Promise.resolve(true);
    },
    give: key => {
      const window = taken.get(key);
      if (window != null) window.count--;
      return Promise.resolve();
    },
  };
};
