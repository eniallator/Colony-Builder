import {
  unsafeConnectionId,
  unsafeHostSecret,
  unsafeRawPassword,
  type HostSecret,
  type MemberRequest,
  type RawPassword,
  type RoomCode,
} from "@colony-builder/shared";
import { raise, unsafeTag } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { HashedPassword } from "../types.ts";
import { createRoom, reclaimRoom } from "./host.ts";
import { reintroduce } from "./introduce.ts";
import {
  fakeConnection,
  fakeServices,
  GRACE,
  GUEST,
  HOST,
  testRoom,
  TTL,
} from "#test/room";

const { newCode, hashPassword } = vi.hoisted(() => ({
  newCode: vi.fn<(length: number) => RoomCode>(),
  hashPassword: vi.fn<(password: RawPassword) => Promise<HashedPassword>>(),
}));
vi.mock("../secrets.ts", () => ({
  newCode,
  hashPassword,
  newToken: () => "token",
  hashToken: (token: string) => `#${token}`,
  publicHostId: (secret: HostSecret) => `#${secret}`,
}));
vi.mock("./introduce.ts", () => ({ reintroduce: vi.fn() }));

const HASH = unsafeTag<HashedPassword>()("hash");
const SECRET = unsafeHostSecret("secret");
const PASSWORD = unsafeRawPassword("password");
const OTHER = unsafeConnectionId("other");
const { code } = testRoom();

const create = async (fakes = fakeServices(), password?: RawPassword) => {
  const connection = fakeConnection(HOST);
  await createRoom(fakes.services, connection, {
    type: "create",
    version: 1,
    password,
    secret: SECRET,
  });
  return { ...fakes, connection };
};

// A host, and what they can then say of their room.
const hosting = async () => {
  const host = await create();
  const [member] =
    host.connection.enter.mock.lastCall ?? raise(new Error("Never entered"));
  const { handle, leave } = member ?? raise(new Error("Not in a room"));
  return { ...host, handle, leave };
};

const reclaim = async (
  fakes = fakeServices(),
  changes: { secret?: HostSecret; version?: number } = {}
) => {
  const connection = fakeConnection(HOST);
  await reclaimRoom(fakes.services, connection, {
    type: "reclaim",
    version: 1,
    code,
    secret: SECRET,
    ...changes,
  });
  return { ...fakes, connection };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(reintroduce).mockReset();
  newCode.mockReset().mockReturnValue(code);
  hashPassword.mockReset().mockResolvedValue(HASH);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("createRoom", () => {
  it("keeps hashes, and tells the host the code and token", async () => {
    const { services, connection } = await create(fakeServices(), PASSWORD);

    const { code: _, ...made } = testRoom({ passwordHash: HASH });
    expect(services.store.create).toHaveBeenCalledExactlyOnceWith({
      ...made,
      code,
    });
    expect(connection.send).toHaveBeenCalledExactlyOnceWith({
      type: "created",
      code,
      token: "token",
    });
  });

  it.each([undefined, unsafeRawPassword("")])(
    "has no password for %o",
    async password => {
      await create(fakeServices(), password);

      expect(hashPassword).not.toHaveBeenCalled();
    }
  );

  it("tries another code when one is taken", async () => {
    const fakes = fakeServices();
    fakes.services.store.create.mockResolvedValueOnce(false);

    const { connection } = await create(fakes);

    expect(fakes.services.store.create).toHaveBeenCalledTimes(2);
    expect(connection.enter).toHaveBeenCalledOnce();
  });

  it("fails when no code is free", async () => {
    const fakes = fakeServices();
    fakes.services.store.create.mockResolvedValue(false);

    await expect(create(fakes)).rejects.toThrow("No room code is free");
  });

  it("keeps the room alive while the host is there", async () => {
    const { services, leave } = await hosting();

    await vi.advanceTimersByTimeAsync(TTL);
    expect(services.store.keepAlive).toHaveBeenCalledWith(code);
    await leave();
    services.store.keepAlive.mockClear();
    await vi.advanceTimersByTimeAsync(TTL);

    expect(services.store.keepAlive).not.toHaveBeenCalled();
  });

  it("logs a failure to keep it alive", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fakes = fakeServices();
    fakes.services.store.keepAlive.mockRejectedValue(new Error("gone"));
    await create(fakes);

    await vi.advanceTimersByTimeAsync(TTL / 3);

    expect(log).toHaveBeenCalled();
  });
});

describe("reclaimRoom", () => {
  it("takes it over, and has each guest connect again", async () => {
    const fakes = fakeServices();
    Object.assign(fakes.room, { hostConnectionId: OTHER, isLocked: true });

    const { services, connection } = await reclaim(fakes);

    expect(services.store.update).toHaveBeenCalledExactlyOnceWith(code, {
      hostConnectionId: HOST,
      isHostAway: false,
    });
    expect(connection.enter).toHaveBeenCalledOnce();
    expect(connection.send).toHaveBeenCalledExactlyOnceWith({
      type: "reclaimed",
      isLocked: true,
    });
    expect(reintroduce).toHaveBeenCalledExactlyOnceWith(services, HOST, GUEST);
  });

  it.each([
    ["refused", { secret: unsafeHostSecret("another") }],
    ["versionMismatch", { version: 2 }],
  ])("is %s given %o", async (error, changes) => {
    const { services, connection } = await reclaim(fakeServices(), changes);

    expect(connection.fail).toHaveBeenCalledExactlyOnceWith(error);
    expect(services.store.update).not.toHaveBeenCalled();
    expect(connection.enter).not.toHaveBeenCalled();
  });

  it("is refused for a room which has gone", async () => {
    const fakes = fakeServices();
    fakes.services.store.get.mockResolvedValue(undefined);

    const { connection } = await reclaim(fakes);

    expect(connection.fail).toHaveBeenCalledExactlyOnceWith("refused");
  });
});

describe("a host's requests", () => {
  it("take connection details to the guest named", async () => {
    const { handle, published } = await hosting();

    await handle({ type: "signal", to: GUEST, data: "answer" });

    expect(published).toEqual([[GUEST, { type: "signal", data: "answer" }]]);
  });

  it("take none to whoever hasn't been admitted, or nobody", async () => {
    const { handle, services, published } = await hosting();
    services.store.isGuest.mockResolvedValue(false);

    await handle({ type: "signal", to: GUEST, data: "answer" });
    await handle({ type: "signal", data: "answer" });

    expect(published).toEqual([]);
  });

  it.each([true, false])("lock the room or not: %o", async locked => {
    const { handle, services } = await hosting();

    await handle({ type: "lock", locked });

    expect(services.store.update).toHaveBeenCalledExactlyOnceWith(code, {
      isLocked: locked,
    });
  });

  it.each([
    [PASSWORD, HASH],
    [undefined, undefined],
  ])("set the password %o", async (password, passwordHash) => {
    const { handle, services } = await hosting();

    await handle({ type: "setPassword", password });

    expect(services.store.update).toHaveBeenCalledExactlyOnceWith(code, {
      passwordHash,
    });
  });

  it("replace the invite, telling the host the token", async () => {
    const { handle, services, connection } = await hosting();

    await handle({ type: "newInvite" });

    expect(services.store.update).toHaveBeenCalledExactlyOnceWith(code, {
      inviteHash: "#token",
    });
    expect(connection.send).toHaveBeenLastCalledWith({
      type: "invite",
      token: "token",
    });
  });

  it("end the room, telling its guests", async () => {
    const { handle, services, connection, published } = await hosting();

    await handle({ type: "closeRoom" });

    expect(connection.enter).toHaveBeenLastCalledWith(undefined);
    expect(services.store.delete).toHaveBeenCalledExactlyOnceWith(code);
    expect(published).toEqual([[GUEST, { type: "closed" }]]);
  });

  it("put a guest out, and tell them", async () => {
    const { handle, services, published } = await hosting();

    await handle({ type: "remove", guest: GUEST });

    expect(services.store.removeGuest).toHaveBeenCalledWith(code, GUEST);
    expect(published).toEqual([[GUEST, { type: "closed" }]]);
  });

  it("put out nobody who isn't in it", async () => {
    const { handle, services, published } = await hosting();
    services.store.isGuest.mockResolvedValue(false);

    await handle({ type: "remove", guest: GUEST });

    expect(published).toEqual([]);
  });

  it("are not a guest's to make", async () => {
    const { handle, connection } = await hosting();

    await handle({ type: "rejoin" });

    expect(connection.fail).toHaveBeenCalledExactlyOnceWith("badMessage");
  });

  it.each<MemberRequest>([
    { type: "closeRoom" },
    { type: "signal", to: GUEST, data: "answer" },
  ])("do nothing once another has taken the room over: %o", async request => {
    const { handle, room, services, published } = await hosting();
    room.hostConnectionId = OTHER;

    await handle(request);

    expect(published).toEqual([]);
    expect(services.store.delete).not.toHaveBeenCalled();
  });
});

describe("a host who has gone", () => {
  const gone = async () => {
    const host = await hosting();
    await host.leave();
    return host;
  };

  it("has the room held for them, and the guests told", async () => {
    const { services, published } = await gone();

    expect(services.store.update).toHaveBeenCalledExactlyOnceWith(code, {
      isHostAway: true,
    });
    expect(services.store.keepAlive).toHaveBeenCalledWith(code);
    expect(services.store.delete).not.toHaveBeenCalled();
    expect(published).toEqual([[GUEST, { type: "hostAway" }]]);
  });

  it("loses the room if they don't come back in time", async () => {
    const { services, published } = await gone();

    await vi.advanceTimersByTimeAsync(GRACE);

    expect(services.store.delete).toHaveBeenCalledWith(code);
    expect(published.at(-1)).toEqual([GUEST, { type: "closed" }]);
  });

  it("keeps the room if they have come back", async () => {
    const { services, room } = await gone();
    room.isHostAway = false;

    await vi.advanceTimersByTimeAsync(GRACE);

    expect(services.store.delete).not.toHaveBeenCalled();
  });

  it("logs a failure to end the room", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { services } = await gone();
    services.store.get.mockRejectedValue(new Error("gone"));

    await vi.advanceTimersByTimeAsync(GRACE);

    expect(log).toHaveBeenCalled();
  });

  it("leaves a room alone which another has taken over", async () => {
    const { leave, room, services } = await hosting();
    room.hostConnectionId = OTHER;

    await leave();

    expect(services.store.update).not.toHaveBeenCalled();
  });
});
