import {
  encServerMessage,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  unsafeConnectionId,
  unsafeHostSecret,
  unsafePublicHostId,
  unsafeRawPassword,
  unsafeRawToken,
  unsafeRoomCode,
  type DispatchReply,
  type RawPassword,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DispatchListeners } from "./dispatch.ts";
import { hostRoom } from "./host.ts";

const { connectDispatch, channelLink, createPeer, bridgeGuest } = vi.hoisted(
  () => ({
    connectDispatch:
      vi.fn<
        (url: string, request: unknown, listeners: DispatchListeners) => unknown
      >(),
    channelLink: vi.fn<() => unknown>(),
    createPeer:
      vi.fn<(iceServers: unknown, signal: (data: string) => void) => unknown>(),
    bridgeGuest: vi.fn(),
  })
);
vi.mock("./dispatch.ts", () => ({ connectDispatch }));
vi.mock("./link.ts", () => ({ channelLink }));
vi.mock("./peer.ts", () => ({ createPeer }));
vi.mock("./bridge.ts", () => ({ bridgeGuest }));

const dispatch = { send: vi.fn(), close: vi.fn() };
const events = { addGuest: vi.fn(), closed: vi.fn(), invited: vi.fn() };

const fakePeer = () => ({
  connection: Object.assign(new EventTarget(), { close: vi.fn() }),
  receive: vi.fn(() => Promise.resolve()),
});
const fakeLink = () => ({
  send: vi.fn<(bytes: Uint8Array) => void>(),
  onClose: vi.fn<(listener: () => void) => void>(),
  close: vi.fn(),
});

const listeners = (): DispatchListeners =>
  connectDispatch.mock.lastCall?.[2] ??
  raise(new Error("Dispatch was not connected"));
const hear = (reply: DispatchReply) => {
  listeners().reply(reply);
};

const SECRET = unsafeHostSecret("secret");
const GUEST = unsafeConnectionId("guest");
const STRANGER = unsafeConnectionId("stranger");

const host = (password?: RawPassword) =>
  hostRoom("ws://dispatch", { password, secret: SECRET }, events);

const CODE = unsafeRoomCode("CODE");
const TOKEN = unsafeRawToken("token");

const hosting = async () => {
  const result = host();
  hear({ type: "created", code: CODE, token: TOKEN });
  const room = await result;
  return typeof room === "string" ? raise(new Error(room)) : room;
};

// A guest who has been let in, but not yet connected.
const welcomed = (id = GUEST) => {
  const peer = fakePeer();
  createPeer.mockReturnValueOnce(peer);
  hear({ type: "guest", id, iceServers: [] });
  return peer;
};

const connected = (id = GUEST) => {
  const peer = welcomed(id);
  const link = fakeLink();
  channelLink.mockReturnValueOnce(link);
  const channel = {};
  peer.connection.dispatchEvent(
    Object.assign(new Event("datachannel"), { channel })
  );
  return { peer, link, channel };
};

beforeEach(() => {
  connectDispatch.mockReset().mockReturnValue(dispatch);
  channelLink.mockReset();
  createPeer.mockReset();
  bridgeGuest.mockReset();
  dispatch.send.mockClear();
  dispatch.close.mockClear();
  events.addGuest.mockClear();
  events.closed.mockClear();
  events.invited.mockClear();
  vi.stubGlobal(
    "MessageChannel",
    class {
      readonly port1 = "bridge end";
      readonly port2 = "worker end";
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a hosted room", () => {
  it("is locked, and has its password and invite changed", async () => {
    const room = await hosting();
    const password = unsafeRawPassword("p");

    room.setLocked(true);
    room.setPassword(password);
    room.newInvite();

    expect(dispatch.send.mock.calls).toEqual([
      [{ type: "lock", locked: true }],
      [{ type: "setPassword", password }],
      [{ type: "newInvite" }],
    ]);
  });

  it("takes the new token, and says so", async () => {
    const room = await hosting();
    const token = unsafeRawToken("new");

    hear({ type: "invite", token });

    expect(room.token).toBe(token);
    expect(events.invited).toHaveBeenCalledExactlyOnceWith(room);
  });

  it("is told of no token before there is a room", () => {
    void host();

    hear({ type: "invite", token: TOKEN });

    expect(events.invited).not.toHaveBeenCalled();
  });
});

describe("hostRoom", () => {
  it("asks for a room, and gives its code and token", async () => {
    const result = host(unsafeRawPassword("password"));
    expect(connectDispatch).toHaveBeenCalledWith(
      "ws://dispatch",
      {
        type: "create",
        version: PROTOCOL_VERSION,
        password: "password",
        secret: SECRET,
      },
      expect.anything()
    );

    hear({ type: "created", code: CODE, token: TOKEN });

    await expect(result).resolves.toMatchObject({
      code: "CODE",
      token: "token",
    });
  });

  it("gives why a room can't be made", async () => {
    const result = host();

    hear({ type: "error", error: "failed" });

    await expect(result).resolves.toBe("failed");
    expect(dispatch.close).toHaveBeenCalledOnce();
  });

  it("gives up when the dispatch server can't be reached", async () => {
    const result = host();

    listeners().closed();

    await expect(result).resolves.toBe("unreachable");
    expect(events.closed).not.toHaveBeenCalled();
  });

  it("carries on past an error once hosting", async () => {
    await hosting();

    hear({ type: "error", error: "badMessage" });

    expect(dispatch.close).not.toHaveBeenCalled();
  });

  it("says when the room is lost", async () => {
    await hosting();

    listeners().closed();

    expect(events.closed).toHaveBeenCalledOnce();
  });

  it("carries what each end says about itself", async () => {
    await hosting();
    const peer = welcomed();
    const [, signal] = createPeer.mock.lastCall ?? [];

    signal?.("mine");
    hear({ type: "signal", from: GUEST, data: "theirs" });
    hear({ type: "signal", from: STRANGER, data: "other" });
    hear({ type: "signal", data: "nameless" });
    hear({
      type: "joined",
      iceServers: [],
      publicHostId: unsafePublicHostId("host"),
    });

    expect(dispatch.send).toHaveBeenCalledWith({
      type: "signal",
      to: "guest",
      data: "mine",
    });
    expect(peer.receive).toHaveBeenCalledExactlyOnceWith("theirs");
  });

  it("bridges a connected guest to the game", async () => {
    await hosting();

    const { peer, link, channel } = connected();

    expect(channelLink).toHaveBeenCalledWith(
      peer.connection,
      channel,
      MAX_MESSAGE_BYTES
    );
    expect(bridgeGuest).toHaveBeenCalledWith(
      link,
      "bridge end",
      expect.any(Function)
    );
    expect(events.addGuest).toHaveBeenCalledWith("worker end");
  });

  it("has a guest the game puts out removed from the room", async () => {
    await hosting();
    connected();
    const removed = bridgeGuest.mock.lastCall?.[2] as () => void;

    removed();

    expect(dispatch.send).toHaveBeenCalledExactlyOnceWith({
      type: "remove",
      guest: GUEST,
    });
  });

  it.each([
    ["had connected", () => connected().link.close],
    ["was still connecting", () => welcomed().connection.close],
  ])(
    "lets go of what a guest who %s had, as they come again",
    async (_, before) => {
      await hosting();
      const close = before();

      welcomed();

      expect(close).toHaveBeenCalledOnce();
    }
  );

  it("keeps a guest who came again when their old link closes", async () => {
    const room = await hosting();
    const old = connected();
    const { link } = connected();
    const [onClose] = old.link.onClose.mock.lastCall ?? [];

    onClose?.();
    room.close();

    expect(link.close).toHaveBeenCalledOnce();
  });

  it("takes a room back, as locked as it was", async () => {
    const reclaim = { code: CODE, token: TOKEN };
    const result = hostRoom(
      "ws://dispatch",
      { password: undefined, secret: SECRET, reclaim },
      events
    );

    hear({ type: "reclaimed", isLocked: true });

    expect(connectDispatch).toHaveBeenCalledWith(
      "ws://dispatch",
      {
        type: "reclaim",
        version: PROTOCOL_VERSION,
        code: CODE,
        secret: SECRET,
      },
      expect.anything()
    );
    await expect(result).resolves.toMatchObject({
      ...reclaim,
      isLocked: true,
    });
  });

  it("is not taken back without being asked to be", () => {
    const resolved = vi.fn();
    void host().then(resolved);

    hear({ type: "reclaimed", isLocked: false });

    expect(resolved).not.toHaveBeenCalled();
  });

  it("gives up on a guest who leaves before connecting", async () => {
    await hosting();
    const peer = welcomed();

    hear({ type: "guestLeft", id: GUEST });
    hear({ type: "guestLeft", id: GUEST });
    hear({ type: "signal", from: GUEST, data: "late" });

    expect(peer.connection.close).toHaveBeenCalledOnce();
    expect(peer.receive).not.toHaveBeenCalled();
  });

  it("keeps a connected guest the dispatch server has lost", async () => {
    await hosting();
    const { peer, link } = connected();

    hear({ type: "guestLeft", id: GUEST });

    expect(peer.connection.close).not.toHaveBeenCalled();
    expect(link.close).not.toHaveBeenCalled();
  });

  it("forgets a guest whose link closes", async () => {
    const room = await hosting();
    const { link } = connected();
    const [onClose] = link.onClose.mock.lastCall ?? [];

    onClose?.();
    room.close();

    expect(link.close).not.toHaveBeenCalled();
  });

  it("disconnects everyone when closed", async () => {
    const room = await hosting();
    const { link } = connected(unsafeConnectionId("first"));
    const waiting = welcomed(unsafeConnectionId("second"));

    room.close();
    listeners().closed();

    expect(link.send).toHaveBeenCalledExactlyOnceWith(
      encServerMessage.encode({ type: "error", error: { type: "hostLeft" } })
    );
    expect(link.send).toHaveBeenCalledBefore(link.close);
    expect(link.close).toHaveBeenCalledOnce();
    expect(waiting.connection.close).toHaveBeenCalledOnce();
    expect(dispatch.send).toHaveBeenLastCalledWith({ type: "closeRoom" });
    expect(dispatch.send).toHaveBeenCalledBefore(dispatch.close);
    expect(dispatch.close).toHaveBeenCalledOnce();
    expect(events.closed).not.toHaveBeenCalled();
  });
});
