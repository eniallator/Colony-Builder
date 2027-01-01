import {
  unsafeRawPassword,
  unsafeRawToken,
  unsafeRoomCode,
  type MemberRequest,
  type RawPassword,
} from "@colony-builder/shared";
import { raise, unsafeTag } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HashedPassword } from "../types.ts";
import { joinRoom } from "./guest.ts";
import { introduce, reintroduce } from "./introduce.ts";
import type { Request } from "./types.ts";
import {
  fakeConnection,
  fakeServices,
  GUEST,
  HOST,
  testRoom,
} from "#test/room";

const { isPassword } = vi.hoisted(() => ({
  isPassword:
    vi.fn<(password: RawPassword, hash: HashedPassword) => Promise<boolean>>(),
}));
vi.mock("../secrets.ts", () => ({
  isPassword,
  hashToken: (token: string) => `#${token}`,
}));
vi.mock("./introduce.ts", () => ({
  introduce: vi.fn(),
  reintroduce: vi.fn(),
}));

const HASH = unsafeTag<HashedPassword>()("hash");
const { code, publicHostId } = testRoom();

const byCode: Request<"join"> = {
  type: "join",
  version: 1,
  code: unsafeRoomCode(" code "),
};
const byInvite: Request<"joinInvite"> = {
  type: "joinInvite",
  version: 1,
  token: unsafeRawToken("token"),
};

const join = async (
  fakes = fakeServices(),
  request: Request<"join"> | Request<"joinInvite"> = byCode
) => {
  const connection = fakeConnection();
  await joinRoom(fakes.services, connection, request);
  return { ...fakes, connection };
};

// A guest who is in, and what they can then ask.
const joined = async () => {
  const guest = await join();
  const [member] =
    guest.connection.enter.mock.lastCall ?? raise(new Error("Never entered"));
  const { handle, leave } = member ?? raise(new Error("Not in a room"));
  return { ...guest, handle, leave };
};

beforeEach(() => {
  vi.mocked(introduce).mockReset();
  vi.mocked(reintroduce).mockReset();
  isPassword.mockReset().mockResolvedValue(true);
});

describe("joinRoom", () => {
  it("lets a guest in, telling the host first", async () => {
    const { services, connection } = await join();

    expect(services.store.get).toHaveBeenCalledWith(code);
    expect(services.store.addGuest).toHaveBeenCalledWith(code, GUEST);
    expect(introduce).toHaveBeenCalledExactlyOnceWith(services, HOST, GUEST);
    expect(introduce).toHaveBeenCalledBefore(connection.send);
    expect(connection.send).toHaveBeenCalledExactlyOnceWith({
      type: "joined",
      iceServers: [{ urls: [GUEST] }],
      publicHostId,
    });
  });

  it("lets a guest in by invite, without the password", async () => {
    const fakes = fakeServices();
    fakes.room.passwordHash = HASH;

    const { connection } = await join(fakes, byInvite);

    expect(fakes.services.store.findByInvite).toHaveBeenCalledWith("#token");
    expect(isPassword).not.toHaveBeenCalled();
    expect(connection.enter).toHaveBeenCalledOnce();
  });

  it.each([unsafeRawPassword("password"), undefined])(
    "checks %o against the room's password",
    async password => {
      const fakes = fakeServices();
      fakes.room.passwordHash = HASH;

      const { connection } = await join(fakes, { ...byCode, password });

      expect(isPassword).toHaveBeenCalledWith(password ?? "", HASH);
      expect(connection.enter).toHaveBeenCalledOnce();
    }
  );

  it("counts only failed joins against an address", async () => {
    const { services } = await join();

    expect(services.limiter.take).toHaveBeenCalledExactlyOnceWith("address");
    expect(services.limiter.give).toHaveBeenCalledExactlyOnceWith("address");
  });

  it("refuses a wrong password and a missing room alike", async () => {
    isPassword.mockResolvedValue(false);
    const locked = fakeServices();
    locked.room.passwordHash = HASH;
    const empty = fakeServices();
    empty.services.store.get.mockResolvedValue(undefined);

    for (const fakes of [locked, empty]) {
      const { connection, services } = await join(fakes);

      expect(connection.fail).toHaveBeenCalledExactlyOnceWith("refused");
      expect(connection.enter).not.toHaveBeenCalled();
      expect(services.limiter.give).not.toHaveBeenCalled();
    }
  });

  it("turns away an address with no attempts left", async () => {
    const fakes = fakeServices();
    fakes.services.limiter.take.mockResolvedValue(false);

    const { connection } = await join(fakes);

    expect(connection.fail).toHaveBeenCalledExactlyOnceWith("rateLimited");
    expect(fakes.services.store.get).not.toHaveBeenCalled();
  });

  it("refuses a guest of another version", async () => {
    const { connection } = await join(fakeServices(), {
      ...byCode,
      version: 2,
    });

    expect(connection.fail).toHaveBeenCalledExactlyOnceWith("versionMismatch");
    expect(connection.enter).not.toHaveBeenCalled();
  });

  it.each([
    ["locked", { isLocked: true }],
    ["hostAway", { isHostAway: true }],
  ])("turns a guest away from a room which is %s", async (error, state) => {
    for (const request of [byCode, byInvite]) {
      const fakes = fakeServices();
      Object.assign(fakes.room, state);

      const { connection } = await join(fakes, request);

      expect(connection.fail).toHaveBeenCalledExactlyOnceWith(error);
      expect(connection.enter).not.toHaveBeenCalled();
    }
  });
});

describe("a guest's requests", () => {
  it("take connection details to the host, saying who from", async () => {
    const { handle, published } = await joined();

    await handle({ type: "signal", data: "offer" });

    expect(published).toEqual([
      [HOST, { type: "signal", from: GUEST, data: "offer" }],
    ]);
  });

  it("take none once they are out of the room", async () => {
    const { handle, services, published } = await joined();
    services.store.isGuest.mockResolvedValue(false);

    await handle({ type: "signal", data: "offer" });

    expect(published).toEqual([]);
  });

  it("have them introduced to the host again", async () => {
    const { handle, services } = await joined();

    await handle({ type: "rejoin" });

    expect(reintroduce).toHaveBeenCalledExactlyOnceWith(services, HOST, GUEST);
  });

  it("are told when the host is away", async () => {
    const { handle, room, connection } = await joined();
    room.isHostAway = true;

    await handle({ type: "rejoin" });

    expect(connection.send).toHaveBeenLastCalledWith({ type: "hostAway" });
    expect(reintroduce).not.toHaveBeenCalled();
  });

  it("are told when there is no room for them", async () => {
    const gone = await joined();
    gone.services.store.get.mockResolvedValue(undefined);
    const removed = await joined();
    removed.services.store.isGuest.mockResolvedValue(false);

    for (const { handle, connection } of [gone, removed]) {
      await handle({ type: "rejoin" });

      expect(connection.send).toHaveBeenLastCalledWith({ type: "closed" });
    }
  });

  it.each<MemberRequest>([
    { type: "lock", locked: true },
    { type: "closeRoom" },
  ])("may not manage the room: %o", async request => {
    const { handle, connection, services } = await joined();

    await handle(request);

    expect(connection.fail).toHaveBeenCalledExactlyOnceWith("badMessage");
    expect(services.store.update).not.toHaveBeenCalled();
    expect(services.store.delete).not.toHaveBeenCalled();
  });
});

describe("a guest who has gone", () => {
  it("is taken out, telling only the host", async () => {
    const { leave, services, published } = await joined();

    await leave();

    expect(services.store.removeGuest).toHaveBeenCalledWith(code, GUEST);
    expect(published).toEqual([[HOST, { type: "guestLeft", id: GUEST }]]);
  });

  it("is not spoken of if already out", async () => {
    const { leave, services, published } = await joined();
    services.store.isGuest.mockResolvedValue(false);

    await leave();

    expect(published).toEqual([]);
  });
});
