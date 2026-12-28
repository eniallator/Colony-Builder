import {
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  type DispatchReply,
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
const events = { addGuest: vi.fn(), closed: vi.fn() };

const fakePeer = () => ({
  connection: Object.assign(new EventTarget(), { close: vi.fn() }),
  receive: vi.fn(() => Promise.resolve()),
});
const fakeLink = () => ({
  onClose: vi.fn<(listener: () => void) => void>(),
  close: vi.fn(),
});

const listeners = (): DispatchListeners =>
  connectDispatch.mock.lastCall?.[2] ??
  raise(new Error("Dispatch was not connected"));
const hear = (reply: DispatchReply) => {
  listeners().reply(reply);
};

const host = (password?: string) => hostRoom("ws://dispatch", password, events);

const hosting = async () => {
  const result = host();
  hear({ type: "created", code: "CODE", token: "token" });
  const room = await result;
  return typeof room === "string" ? raise(new Error(room)) : room;
};

// A guest who has been let in, but not yet connected.
const welcomed = (id = "guest") => {
  const peer = fakePeer();
  createPeer.mockReturnValueOnce(peer);
  hear({ type: "guest", id, iceServers: [] });
  return peer;
};

const connected = (id = "guest") => {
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

describe("hostRoom", () => {
  it("asks for a room, and gives its code and token", async () => {
    const result = host("password");
    expect(connectDispatch).toHaveBeenCalledWith(
      "ws://dispatch",
      { type: "create", version: PROTOCOL_VERSION, password: "password" },
      expect.anything()
    );

    hear({ type: "created", code: "CODE", token: "token" });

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
    hear({ type: "signal", from: "guest", data: "theirs" });
    hear({ type: "signal", from: "stranger", data: "other" });
    hear({ type: "signal", data: "nameless" });
    hear({ type: "joined", iceServers: [] });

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
    expect(bridgeGuest).toHaveBeenCalledWith(link, "bridge end");
    expect(events.addGuest).toHaveBeenCalledWith("worker end");
  });

  it("gives up on a guest who leaves before connecting", async () => {
    await hosting();
    const peer = welcomed();

    hear({ type: "guestLeft", id: "guest" });
    hear({ type: "guestLeft", id: "guest" });
    hear({ type: "signal", from: "guest", data: "late" });

    expect(peer.connection.close).toHaveBeenCalledOnce();
    expect(peer.receive).not.toHaveBeenCalled();
  });

  it("keeps a connected guest the dispatch server has lost", async () => {
    await hosting();
    const { peer, link } = connected();

    hear({ type: "guestLeft", id: "guest" });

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
    const { link } = connected("first");
    const waiting = welcomed("second");

    room.close();
    listeners().closed();

    expect(link.close).toHaveBeenCalledOnce();
    expect(waiting.connection.close).toHaveBeenCalledOnce();
    expect(dispatch.close).toHaveBeenCalledOnce();
    expect(events.closed).not.toHaveBeenCalled();
  });
});
