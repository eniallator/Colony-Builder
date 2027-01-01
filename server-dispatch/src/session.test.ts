import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createRoom,
  joinRoom,
  reclaimRoom,
  type Member,
  type RoomConnection,
} from "./room/index.ts";
import { createSession } from "./session.ts";
import { fakeServices, GUEST } from "#test/room";

vi.mock(import("./room/index.ts"), async importOriginal => ({
  ...(await importOriginal()),
  createRoom: vi.fn(),
  joinRoom: vi.fn(),
  reclaimRoom: vi.fn(),
}));

const create = { type: "create", version: 1, secret: "secret" };
const join = { type: "join", version: 1, code: "code" };

const connect = () => {
  const { services } = fakeServices();
  const stop = vi.fn(() => Promise.resolve());
  services.broker.subscribe.mockResolvedValue(stop);
  const send = vi.fn<RoomConnection["send"]>();
  const session = createSession(services, {
    id: GUEST,
    address: "address",
    send,
  });
  const say = (message: unknown) => session.receive(JSON.stringify(message));
  return { services, stop, send, session, say };
};

const member = () => ({
  handle: vi.fn<Member["handle"]>(() => Promise.resolve()),
  leave: vi.fn<Member["leave"]>(() => Promise.resolve()),
});

// A connection which has been given a place in a room.
const inRoom = async () => {
  const held = member();
  vi.mocked(createRoom).mockImplementationOnce((_, connection) => {
    connection.enter(held);
    return Promise.resolve();
  });
  const connected = connect();
  await connected.say(create);
  const [, connection] =
    vi.mocked(createRoom).mock.lastCall ?? raise(new Error("Never created"));
  return { ...connected, member: held, connection };
};

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createSession", () => {
  it("is delivered what is published to the connection", () => {
    const { services, send } = connect();

    expect(services.broker.subscribe).toHaveBeenCalledWith(GUEST, send);
  });

  it.each([
    [create, createRoom],
    [join, joinRoom],
    [{ type: "joinInvite", version: 1, token: "token" }, joinRoom],
    [
      { type: "reclaim", version: 1, code: "code", secret: "secret" },
      reclaimRoom,
    ],
  ])("hands %o to what enters a room", async (request, enterRoom) => {
    const { say, services } = connect();

    await say(request);

    expect(enterRoom).toHaveBeenCalledExactlyOnceWith(
      services,
      expect.objectContaining({ id: GUEST, address: "address" }),
      request
    );
  });

  it("enters one room at a time", async () => {
    const { say, send } = await inRoom();

    await say(join);

    expect(send).toHaveBeenLastCalledWith({
      type: "error",
      error: "alreadyInRoom",
    });
    expect(joinRoom).not.toHaveBeenCalled();
  });

  it("can enter another once out of one", async () => {
    const { say, connection } = await inRoom();

    connection.enter(undefined);
    await say(join);

    expect(joinRoom).toHaveBeenCalledOnce();
  });

  it.each([{ type: "rejoin" }, { type: "lock", locked: true }])(
    "hands %o to its place in the room",
    async request => {
      const { say, member: held } = await inRoom();

      await say(request);

      expect(held.handle).toHaveBeenCalledExactlyOnceWith(request);
    }
  );

  it.each(["not json", "{}", '{"type":"rejoin"}'])(
    "refuses %o outside a room",
    async text => {
      const { session, send } = connect();

      await session.receive(text);

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "error",
        error: "badMessage",
      });
    }
  );

  it("sends the errors the room code fails with", async () => {
    const { connection, send } = await inRoom();

    connection.fail("locked");

    expect(send).toHaveBeenLastCalledWith({ type: "error", error: "locked" });
  });

  it("deals with one thing at a time", async () => {
    const { say, send } = connect();
    let finish: () => void = () => undefined;
    vi.mocked(joinRoom).mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve;
      })
    );

    void say(join);
    const second = say({ type: "rejoin" });
    await Promise.resolve();
    expect(send).not.toHaveBeenCalled();
    finish();
    await second;

    expect(send).toHaveBeenCalledOnce();
  });

  it("says when something fails, and logs why", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(joinRoom).mockRejectedValue(new Error("gone"));
    const { say, send } = connect();

    await say(join);

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "error",
      error: "failed",
    });
    expect(log).toHaveBeenCalled();
  });

  it("stops listening and leaves its room when closed", async () => {
    const { session, stop, member: held } = await inRoom();

    await session.close();

    expect(stop).toHaveBeenCalledOnce();
    expect(held.leave).toHaveBeenCalledOnce();
  });

  it("has nothing to leave outside a room", async () => {
    const { session, stop } = connect();

    await session.close();

    expect(stop).toHaveBeenCalledOnce();
  });
});
