import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { memoryLimiter, memoryRoomStore } from "./memory.ts";

const TTL = 1000;
const room = {
  code: "CODE",
  hostId: "host",
  version: 1,
  passwordHash: undefined,
  inviteHash: "invite",
};

const storeWithRoom = async () => {
  const store = memoryRoomStore(TTL);
  await store.create(room);
  return store;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("memoryRoomStore", () => {
  it("finds a room by its code or its invite", async () => {
    const store = await storeWithRoom();

    await expect(store.get(room.code)).resolves.toEqual(room);
    await expect(store.findByInvite(room.inviteHash)).resolves.toEqual(room);
    await expect(store.get("other")).resolves.toBeUndefined();
    await expect(store.findByInvite("other")).resolves.toBeUndefined();
  });

  it("won't give out a code twice", async () => {
    const store = await storeWithRoom();

    await expect(store.create(room)).resolves.toBe(false);
  });

  it("forgets a room which isn't kept alive", async () => {
    const store = await storeWithRoom();

    vi.advanceTimersByTime(TTL);

    await expect(store.get(room.code)).resolves.toBeUndefined();
    await expect(store.create(room)).resolves.toBe(true);
  });

  it("keeps a room for longer when asked", async () => {
    const store = await storeWithRoom();
    vi.advanceTimersByTime(TTL - 1);

    await store.keepAlive(room.code);
    await store.keepAlive("other");
    vi.advanceTimersByTime(TTL - 1);

    await expect(store.get(room.code)).resolves.toEqual(room);
  });

  it("holds who is in a room, until they leave", async () => {
    const store = await storeWithRoom();

    await store.addGuest(room.code, "guest");
    await expect(store.isGuest(room.code, "guest")).resolves.toBe(true);
    await expect(store.isGuest(room.code, "other")).resolves.toBe(false);

    await store.removeGuest(room.code, "guest");
    await expect(store.isGuest(room.code, "guest")).resolves.toBe(false);
  });

  it("gives back the guests of a room it deletes", async () => {
    const store = await storeWithRoom();
    await store.addGuest(room.code, "guest");

    await expect(store.delete(room.code)).resolves.toEqual(["guest"]);
    await expect(store.get(room.code)).resolves.toBeUndefined();
    await expect(store.delete(room.code)).resolves.toEqual([]);
  });

  it("does nothing with guests of a room it doesn't have", async () => {
    const store = memoryRoomStore(TTL);

    await store.addGuest("other", "guest");
    await store.removeGuest("other", "guest");

    await expect(store.isGuest("other", "guest")).resolves.toBe(false);
  });
});

describe("memoryLimiter", () => {
  const ATTEMPTS = 2;

  const spent = async () => {
    const limiter = memoryLimiter(ATTEMPTS, TTL);
    await limiter.take("a");
    await limiter.take("a");
    return limiter;
  };

  it("runs out for one key alone", async () => {
    const limiter = await spent();

    await expect(limiter.take("a")).resolves.toBe(false);
    await expect(limiter.take("b")).resolves.toBe(true);
  });

  it("takes back an attempt which shouldn't count", async () => {
    const limiter = await spent();

    await limiter.give("a");
    await limiter.give("unknown");

    await expect(limiter.take("a")).resolves.toBe(true);
  });

  it("starts over after the window", async () => {
    const limiter = await spent();

    vi.advanceTimersByTime(TTL);

    await expect(limiter.take("a")).resolves.toBe(true);
  });
});
