import {
  PROTOCOL_VERSION,
  unsafeConnectionId,
  unsafePublicHostId,
  unsafeRawPassword,
  unsafeRawToken,
  unsafeRoomCode,
  type DispatchReply,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DispatchListeners } from "./dispatch.ts";
import { joinRoom, type RoomKey } from "./guest.ts";

const { connectDispatch, channelLink, createPeer } = vi.hoisted(() => ({
  connectDispatch:
    vi.fn<
      (url: string, request: unknown, listeners: DispatchListeners) => unknown
    >(),
  channelLink: vi.fn<() => unknown>(),
  createPeer:
    vi.fn<(iceServers: unknown, signal: (data: string) => void) => unknown>(),
}));
vi.mock("./dispatch.ts", () => ({ connectDispatch }));
vi.mock("./link.ts", () => ({ channelLink }));
vi.mock("./peer.ts", () => ({ createPeer }));

const dispatch = { send: vi.fn(), close: vi.fn() };
let channel = new EventTarget();
const peer = {
  connection: { createDataChannel: vi.fn(() => channel) },
  offer: vi.fn(() => Promise.resolve()),
  receive: vi.fn(() => Promise.resolve()),
};

const fakeLink = () => {
  const closers: (() => void)[] = [];
  return {
    send: vi.fn(),
    onMessage: vi.fn(),
    onClose: vi.fn((listener: () => void) => {
      closers.push(listener);
    }),
    isOpen: vi.fn(() => true),
    close: vi.fn(() => {
      for (const listener of closers) listener();
    }),
  };
};
let link = fakeLink();

const listeners = (): DispatchListeners =>
  connectDispatch.mock.lastCall?.[2] ??
  raise(new Error("Dispatch was not connected"));
const hear = (reply: DispatchReply) => {
  listeners().reply(reply);
};

const CODE = unsafeRoomCode("CODE");
const HOST = unsafePublicHostId("host");

const join = (key: RoomKey = { code: CODE }) => joinRoom("ws://dispatch", key);

// A join which has got as far as the two ends connecting.
const joining = () => {
  const result = join();
  hear({
    type: "joined",
    iceServers: [{ urls: ["stun:a"] }],
    publicHostId: HOST,
  });
  return result;
};

const joined = async () => {
  const result = joining();
  channel.dispatchEvent(new Event("open"));
  const transport = await result;
  return typeof transport === "string"
    ? raise(new Error(transport))
    : transport;
};

beforeEach(() => {
  channel = new EventTarget();
  link = fakeLink();
  connectDispatch.mockReset().mockReturnValue(dispatch);
  channelLink.mockReset().mockReturnValue(link);
  createPeer.mockReset().mockReturnValue(peer);
  dispatch.send.mockClear();
  dispatch.close.mockClear();
  peer.receive.mockClear();
});

describe("joinRoom", () => {
  it.each<[RoomKey, string]>([
    [{ code: CODE, password: unsafeRawPassword("p") }, "join"],
    [{ token: unsafeRawToken("t") }, "joinInvite"],
  ])("asks to join with %o", (key, type) => {
    void join(key);

    expect(connectDispatch).toHaveBeenCalledWith(
      "ws://dispatch",
      { type, version: PROTOCOL_VERSION, ...key },
      expect.anything()
    );
  });

  it("offers the host a connection once let in", () => {
    void joining();

    expect(createPeer).toHaveBeenCalledWith(
      [{ urls: ["stun:a"] }],
      expect.any(Function)
    );
    expect(peer.connection.createDataChannel).toHaveBeenCalledWith("game", {
      ordered: true,
    });
    expect(peer.offer).toHaveBeenCalled();
  });

  it("carries what each end says about itself", () => {
    void joining();
    const [, signal] = createPeer.mock.lastCall ?? [];

    signal?.("mine");
    hear({ type: "signal", data: "theirs" });
    hear({ type: "guestLeft", id: unsafeConnectionId("other") });

    expect(dispatch.send).toHaveBeenCalledWith({
      type: "signal",
      data: "mine",
    });
    expect(peer.receive).toHaveBeenCalledExactlyOnceWith("theirs");
  });

  it.each<[DispatchReply, string]>([
    [{ type: "error", error: "refused" }, "refused"],
    [{ type: "closed" }, "unreachable"],
  ])("gives up on %o", async (reply, failure) => {
    const result = join();

    hear(reply);

    await expect(result).resolves.toBe(failure);
    expect(dispatch.close).toHaveBeenCalled();
  });

  it("gives up when the dispatch server can't be reached", async () => {
    const result = join();
    hear({ type: "signal", data: "early" });

    listeners().closed();

    await expect(result).resolves.toBe("unreachable");
  });

  it("gives up when the host can't be reached", async () => {
    const result = joining();

    link.close();

    await expect(result).resolves.toBe("unreachable");
    expect(dispatch.close).toHaveBeenCalledOnce();
  });

  describe("once connected", () => {
    it("says who is hosting", async () => {
      const transport = await joined();

      expect(transport.publicHostId).toBe(HOST);
    });

    it("sends and hears over the link", async () => {
      const transport = await joined();
      const listener = vi.fn();
      const bytes = Uint8Array.of(1);

      transport.send(bytes);
      transport.onMessage(listener);

      expect(link.send).toHaveBeenCalledWith(bytes);
      expect(link.onMessage).toHaveBeenCalledWith(listener);
    });

    it.each([
      [true, "open"],
      [false, "closed"],
    ])("says whether it is open, when that is %s", async (isOpen, status) => {
      const transport = await joined();
      link.isOpen.mockReturnValue(isOpen);
      const listener = vi.fn();

      transport.onStatusChange(listener);
      link.close();

      expect(listener.mock.calls).toEqual([[status], ["closed"]]);
    });

    it("keeps going if the dispatch server goes", async () => {
      await joined();

      listeners().closed();

      expect(link.close).not.toHaveBeenCalled();
    });

    it("closes both connections when left", async () => {
      const transport = await joined();

      await transport.close();

      expect(link.close).toHaveBeenCalledOnce();
      expect(dispatch.close).toHaveBeenCalledOnce();
    });
  });
});
