import type { DispatchReply } from "@colony-builder/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSession, type Services } from "./session.ts";
import type { Room } from "./store/index.ts";

const { newCode, hashPassword, isPassword } = vi.hoisted(() => ({
  newCode: vi.fn<(length: number) => string>(),
  hashPassword: vi.fn<(password: string) => Promise<string>>(),
  isPassword: vi.fn<(password: string, hash: string) => Promise<boolean>>(),
}));
vi.mock("./secrets.ts", () => ({
  newCode,
  hashPassword,
  isPassword,
  newToken: () => "token",
  hashToken: (token: string) => `#${token}`,
}));

const TTL = 900;

const room: Room = {
  code: "CODE",
  hostId: "host",
  version: 1,
  passwordHash: undefined,
  inviteHash: "#token",
};

const services = () => {
  const published: [string, DispatchReply][] = [];
  const stop = vi.fn(() => Promise.resolve());
  const store = {
    create: vi.fn<Services["store"]["create"]>(() => Promise.resolve(true)),
    get: vi.fn<Services["store"]["get"]>(() => Promise.resolve(room)),
    findByInvite: vi.fn<Services["store"]["findByInvite"]>(() =>
      Promise.resolve(room)
    ),
    keepAlive: vi.fn<Services["store"]["keepAlive"]>(() => Promise.resolve()),
    delete: vi.fn<Services["store"]["delete"]>(() =>
      Promise.resolve(["first", "second"])
    ),
    addGuest: vi.fn<Services["store"]["addGuest"]>(() => Promise.resolve()),
    removeGuest: vi.fn<Services["store"]["removeGuest"]>(() =>
      Promise.resolve()
    ),
    isGuest: vi.fn<Services["store"]["isGuest"]>(() => Promise.resolve(true)),
  };
  const broker = {
    subscribe: vi.fn<Services["broker"]["subscribe"]>(() =>
      Promise.resolve(stop)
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
  return { published, stop, store, broker, limiter, ice };
};

const connect = (fakes = services(), id = "guest") => {
  const sent: DispatchReply[] = [];
  const session = createSession(
    { ...fakes, codeLength: 4, roomTtlMs: TTL },
    {
      id,
      address: "address",
      send: message => {
        sent.push(message);
      },
    }
  );
  const say = (message: unknown) => session.receive(JSON.stringify(message));
  return { ...fakes, session, sent, say };
};

const hosting = async (fakes = services()) => {
  const host = connect(fakes, "host");
  await host.say({ type: "create", version: 1 });
  return host;
};

const joined = async (fakes = services()) => {
  const guest = connect(fakes);
  await guest.say({ type: "join", version: 1, code: "code" });
  return guest;
};

beforeEach(() => {
  vi.useFakeTimers();
  newCode.mockReset().mockReturnValue(room.code);
  hashPassword.mockReset().mockResolvedValue("hash");
  isPassword.mockReset().mockResolvedValue(true);
  room.passwordHash = undefined;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("creating a room", () => {
  it("keeps hashes, and tells the host the code and token", async () => {
    const host = connect(services(), "host");

    await host.say({ type: "create", version: 1, password: "password" });

    expect(host.store.create).toHaveBeenCalledExactlyOnceWith({
      code: room.code,
      hostId: "host",
      version: 1,
      passwordHash: "hash",
      inviteHash: "#token",
    });
    expect(host.sent).toEqual([
      { type: "created", code: room.code, token: "token" },
    ]);
  });

  it.each([undefined, ""])("has no password for %o", async password => {
    const host = connect(services(), "host");

    await host.say({ type: "create", version: 1, password });

    expect(hashPassword).not.toHaveBeenCalled();
  });

  it("tries another code when one is taken", async () => {
    const fakes = services();
    fakes.store.create.mockResolvedValueOnce(false);

    const host = await hosting(fakes);

    expect(host.store.create).toHaveBeenCalledTimes(2);
    expect(host.sent).toMatchObject([{ type: "created" }]);
  });

  it("fails when no code is free", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fakes = services();
    fakes.store.create.mockResolvedValue(false);

    const host = await hosting(fakes);

    expect(host.sent).toEqual([{ type: "error", error: "failed" }]);
  });

  it("keeps the room alive while the host is there", async () => {
    const host = await hosting();

    await vi.advanceTimersByTimeAsync(TTL);
    expect(host.store.keepAlive).toHaveBeenCalledWith(room.code);
    host.store.keepAlive.mockClear();

    await host.session.close();
    await vi.advanceTimersByTimeAsync(TTL);

    expect(host.store.keepAlive).not.toHaveBeenCalled();
  });

  it("logs a failure to keep it alive", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fakes = services();
    fakes.store.keepAlive.mockRejectedValue(new Error("gone"));
    await hosting(fakes);

    await vi.advanceTimersByTimeAsync(TTL / 3);

    expect(log).toHaveBeenCalled();
  });
});

describe("joining a room", () => {
  it("lets a guest in, telling the host first", async () => {
    const guest = await joined();

    expect(guest.store.get).toHaveBeenCalledWith(room.code);
    expect(guest.store.addGuest).toHaveBeenCalledWith(room.code, "guest");
    expect(guest.published).toEqual([
      [
        "host",
        { type: "guest", id: "guest", iceServers: [{ urls: ["host"] }] },
      ],
    ]);
    expect(guest.sent).toEqual([
      { type: "joined", iceServers: [{ urls: ["guest"] }] },
    ]);
  });

  it("lets a guest in by invite, without the password", async () => {
    room.passwordHash = "hash";
    const guest = connect();

    await guest.say({ type: "joinInvite", version: 1, token: "token" });

    expect(guest.store.findByInvite).toHaveBeenCalledWith("#token");
    expect(isPassword).not.toHaveBeenCalled();
    expect(guest.sent).toMatchObject([{ type: "joined" }]);
  });

  it.each([["password"], [undefined]])(
    "checks %o against the room's password",
    async password => {
      room.passwordHash = "hash";
      const guest = connect();

      await guest.say({ type: "join", version: 1, code: "code", password });

      expect(isPassword).toHaveBeenCalledWith(password ?? "", "hash");
      expect(guest.sent).toMatchObject([{ type: "joined" }]);
    }
  );

  it("counts only failed joins against an address", async () => {
    const guest = await joined();

    expect(guest.limiter.take).toHaveBeenCalledExactlyOnceWith("address");
    expect(guest.limiter.give).toHaveBeenCalledExactlyOnceWith("address");
  });

  it("refuses a wrong password and a missing room alike", async () => {
    room.passwordHash = "hash";
    isPassword.mockResolvedValue(false);
    const wrong = await joined();
    const fakes = services();
    fakes.store.get.mockResolvedValue(undefined);
    const missing = await joined(fakes);

    for (const guest of [wrong, missing]) {
      expect(guest.sent).toEqual([{ type: "error", error: "refused" }]);
      expect(guest.published).toEqual([]);
      expect(guest.limiter.give).not.toHaveBeenCalled();
    }
  });

  it("turns away an address with no attempts left", async () => {
    const fakes = services();
    fakes.limiter.take.mockResolvedValue(false);

    const guest = await joined(fakes);

    expect(guest.sent).toEqual([{ type: "error", error: "rateLimited" }]);
    expect(guest.store.get).not.toHaveBeenCalled();
  });

  it("refuses a guest of another version", async () => {
    const guest = connect();

    await guest.say({ type: "join", version: 2, code: "code" });

    expect(guest.sent).toEqual([{ type: "error", error: "versionMismatch" }]);
    expect(guest.published).toEqual([]);
  });

  it("is only done once by a connection", async () => {
    const guest = await joined();

    await guest.say({ type: "create", version: 1 });

    expect(guest.sent.at(-1)).toEqual({
      type: "error",
      error: "alreadyInRoom",
    });
    expect(guest.store.create).not.toHaveBeenCalled();
  });
});

describe("signalling", () => {
  it("takes a guest's to the host alone, saying who from", async () => {
    const guest = await joined();
    guest.published.length = 0;

    await guest.say({ type: "signal", to: "another", data: "offer" });

    expect(guest.published).toEqual([
      ["host", { type: "signal", from: "guest", data: "offer" }],
    ]);
  });

  it("takes a host's to the guest named, without saying who from", async () => {
    const host = await hosting();

    await host.say({ type: "signal", to: "guest", data: "answer" });

    expect(host.published).toEqual([
      ["guest", { type: "signal", data: "answer" }],
    ]);
  });

  it("goes nowhere from a host to whoever it hasn't admitted", async () => {
    const host = await hosting();
    host.store.isGuest.mockResolvedValue(false);

    await host.say({ type: "signal", to: "stranger", data: "answer" });
    await host.say({ type: "signal", data: "answer" });

    expect(host.published).toEqual([]);
  });

  it("goes nowhere from a guest whose room has gone", async () => {
    const guest = await joined();
    guest.published.length = 0;
    guest.store.isGuest.mockResolvedValue(false);

    await guest.say({ type: "signal", data: "offer" });

    expect(guest.published).toEqual([]);
  });

  it("is not for a connection outside a room", async () => {
    const guest = connect();

    await guest.say({ type: "signal", data: "offer" });

    expect(guest.sent).toEqual([{ type: "error", error: "badMessage" }]);
  });
});

describe("messages", () => {
  it.each(["not json", "{}"])("refuses %o", async text => {
    const guest = connect();

    await guest.session.receive(text);

    expect(guest.sent).toEqual([{ type: "error", error: "badMessage" }]);
  });

  it("are dealt with one at a time", async () => {
    const guest = connect();

    void guest.say({ type: "join", version: 1, code: "code" });
    await guest.say({ type: "join", version: 1, code: "code" });

    expect(guest.sent.map(({ type }) => type)).toEqual(["joined", "error"]);
  });

  it("are delivered to it from elsewhere", () => {
    const guest = connect();

    expect(guest.broker.subscribe).toHaveBeenCalledWith(
      "guest",
      expect.any(Function)
    );
  });
});

describe("closing", () => {
  it("ends a host's room, and tells its guests", async () => {
    const host = await hosting();

    await host.session.close();

    expect(host.stop).toHaveBeenCalledOnce();
    expect(host.store.delete).toHaveBeenCalledWith(room.code);
    expect(host.published).toEqual([
      ["first", { type: "closed" }],
      ["second", { type: "closed" }],
    ]);
  });

  it("takes a guest out, telling only the host", async () => {
    const guest = await joined();
    guest.published.length = 0;

    await guest.session.close();

    expect(guest.store.removeGuest).toHaveBeenCalledWith(room.code, "guest");
    expect(guest.published).toEqual([
      ["host", { type: "guestLeft", id: "guest" }],
    ]);
  });

  it("says nothing for a guest whose room has gone", async () => {
    const guest = await joined();
    guest.published.length = 0;
    guest.store.isGuest.mockResolvedValue(false);

    await guest.session.close();

    expect(guest.published).toEqual([]);
  });

  it("has nothing to leave outside a room", async () => {
    const guest = connect();

    await guest.session.close();

    expect(guest.stop).toHaveBeenCalledOnce();
    expect(guest.store.delete).not.toHaveBeenCalled();
    expect(guest.published).toEqual([]);
  });
});
