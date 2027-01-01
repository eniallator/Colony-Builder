import {
  unsafeConnectionId,
  unsafePublicHostId,
  unsafeRoomCode,
  type DispatchReply,
} from "@little-foundry/shared";
import { unsafeTag } from "niall-utils/core";
import { vi } from "vitest";

import type { RoomConnection, Services } from "../src/room/index.ts";
import type { Room } from "../src/store/index.ts";
import type { HashedToken } from "../src/types.ts";

export const HOST = unsafeConnectionId("host");
export const GUEST = unsafeConnectionId("guest");
export const TTL = 900;
export const GRACE = 600;

// An open room of `HOST`.
export const testRoom = (overrides: Partial<Room> = {}): Room => ({
  code: unsafeRoomCode("CODE"),
  hostConnectionId: HOST,
  publicHostId: unsafePublicHostId("#secret"),
  version: 1,
  passwordHash: undefined,
  inviteHash: unsafeTag<HashedToken>()("#token"),
  isLocked: false,
  isHostAway: false,
  ...overrides,
});

// Services which all succeed, and whose store holds the one room.
export const fakeServices = () => {
  const room = testRoom();
  const published: [string, DispatchReply][] = [];
  const store = {
    create: vi.fn<Services["store"]["create"]>(() => Promise.resolve(true)),
    get: vi.fn<Services["store"]["get"]>(() => Promise.resolve(room)),
    findByInvite: vi.fn<Services["store"]["findByInvite"]>(() =>
      Promise.resolve(room)
    ),
    update: vi.fn<Services["store"]["update"]>((_, changes) => {
      Object.assign(room, changes);
      return Promise.resolve();
    }),
    keepAlive: vi.fn<Services["store"]["keepAlive"]>(() => Promise.resolve()),
    delete: vi.fn<Services["store"]["delete"]>(() => Promise.resolve([GUEST])),
    addGuest: vi.fn<Services["store"]["addGuest"]>(() => Promise.resolve()),
    removeGuest: vi.fn<Services["store"]["removeGuest"]>(() =>
      Promise.resolve()
    ),
    guestsOf: vi.fn<Services["store"]["guestsOf"]>(() =>
      Promise.resolve([GUEST])
    ),
    isGuest: vi.fn<Services["store"]["isGuest"]>(() => Promise.resolve(true)),
  };
  const broker = {
    subscribe: vi.fn<Services["broker"]["subscribe"]>(() =>
      Promise.resolve(() => Promise.resolve())
    ),
    publish: vi.fn<Services["broker"]["publish"]>((to, message) => {
      published.push([to, message]);
      return Promise.resolve();
    }),
  };
  const limiter = {
    take: vi.fn<Services["limiter"]["take"]>(() => Promise.resolve(true)),
    give: vi.fn<Services["limiter"]["give"]>(() => Promise.resolve()),
  };
  const ice = {
    issue: vi.fn<Services["ice"]["issue"]>(connectionId =>
      Promise.resolve([{ urls: [connectionId] }])
    ),
  };
  const services = {
    store,
    broker,
    limiter,
    ice,
    codeLength: 4,
    roomTtlMs: TTL,
    hostGraceMs: GRACE,
  };
  return { room, published, services };
};

export const fakeConnection = (id = GUEST) => {
  const connection = {
    id,
    address: "address",
    send: vi.fn<RoomConnection["send"]>(),
    fail: vi.fn<RoomConnection["fail"]>(),
    enter: vi.fn<RoomConnection["enter"]>(),
  };
  return connection;
};
