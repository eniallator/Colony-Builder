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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getClientConfig } from "../../config/index.ts";
import type { ConnectionStatus } from "../types.ts";
import type { Dispatch, DispatchListeners } from "./dispatch.ts";
import { joinRoom, type RoomKey } from "./guest.ts";
import type { Link } from "./link.ts";
import type { Peer } from "./peer.ts";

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

// What the transport uses of a peer, and the channel made on it.
interface TestPeer {
  channel: EventTarget;
  connection: { createDataChannel: () => EventTarget; close: () => void };
  offer: Peer["offer"];
  receive: Peer["receive"];
}

// A link which can be heard from.
interface TestLink extends Link {
  receive: (bytes: Uint8Array<ArrayBuffer>) => void;
}

const fakeDispatch = (): Dispatch => ({
  send: vi.fn<Dispatch["send"]>(),
  close: vi.fn<Dispatch["close"]>(),
});

const fakePeer = (): TestPeer => {
  const channel = new EventTarget();
  return {
    channel,
    connection: {
      createDataChannel: vi.fn(() => channel),
      close: vi.fn<() => void>(),
    },
    offer: vi.fn<Peer["offer"]>(() => Promise.resolve()),
    receive: vi.fn<Peer["receive"]>(() => Promise.resolve()),
  };
};

const fakeLink = (): TestLink => {
  let toMessage: (bytes: Uint8Array<ArrayBuffer>) => void = () => undefined;
  let toClose: () => void = () => undefined;
  let isOpen = true;
  return {
    send: vi.fn<Link["send"]>(),
    onMessage: listener => {
      toMessage = listener;
    },
    onClose: listener => {
      toClose = listener;
    },
    isOpen: () => isOpen,
    close: vi.fn<Link["close"]>(() => {
      isOpen = false;
      toClose();
    }),
    receive: bytes => {
      toMessage(bytes);
    },
  };
};

// Everything made, in the order it was.
let dispatches: Dispatch[] = [];
let peers: TestPeer[] = [];
let links: TestLink[] = [];

const latest = <T>(made: T[]): T =>
  made.at(-1) ?? raise(new Error("None has been made"));

const listeners = (): DispatchListeners =>
  connectDispatch.mock.lastCall?.[2] ??
  raise(new Error("Dispatch was not connected"));
const hear = (reply: DispatchReply) => {
  listeners().reply(reply);
};
const openChannel = () => {
  latest(peers).channel.dispatchEvent(new Event("open"));
};

const CODE = unsafeRoomCode("CODE");
const HOST = unsafePublicHostId("host");
const letIn: DispatchReply = {
  type: "joined",
  iceServers: [{ urls: ["stun:a"] }],
  publicHostId: HOST,
};
const reopened: DispatchReply = { type: "reopened", iceServers: [] };

const join = (key: RoomKey = { code: CODE }) => joinRoom("ws://dispatch", key);

// A join which has got as far as the two ends connecting.
const joining = () => {
  const result = join();
  hear(letIn);
  return result;
};

const joined = async () => {
  const result = joining();
  openChannel();
  const transport = await result;
  return typeof transport === "string"
    ? raise(new Error(transport))
    : transport;
};

// A transport, and each status it has said it is.
const watched = async () => {
  const transport = await joined();
  const statuses: ConnectionStatus[] = [];
  transport.onStatusChange(status => {
    statuses.push(status);
  });
  return { transport, statuses };
};

// A connection which has just lost the host.
const lost = async () => {
  const watching = await watched();
  latest(links).close();
  return watching;
};

const { network } = getClientConfig();
const wait = (ms: number) => vi.advanceTimersByTime(ms);

beforeEach(() => {
  vi.useFakeTimers();
  dispatches = [];
  peers = [];
  links = [];
  connectDispatch.mockReset().mockImplementation(() => {
    const made = fakeDispatch();
    dispatches.push(made);
    return made;
  });
  createPeer.mockReset().mockImplementation(() => {
    const made = fakePeer();
    peers.push(made);
    return made;
  });
  channelLink.mockReset().mockImplementation(() => {
    const made = fakeLink();
    links.push(made);
    return made;
  });
});

afterEach(() => {
  vi.useRealTimers();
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

    const peer = latest(peers);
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

    expect(latest(dispatches).send).toHaveBeenCalledWith({
      type: "signal",
      data: "mine",
    });
    expect(latest(peers).receive).toHaveBeenCalledExactlyOnceWith("theirs");
  });

  it.each<[DispatchReply, string]>([
    [{ type: "error", error: "refused" }, "refused"],
    [{ type: "error", error: "rateLimited" }, "rateLimited"],
    [{ type: "hostAway" }, "hostAway"],
    [{ type: "closed" }, "unreachable"],
  ])("gives up on %o", async (reply, failure) => {
    const result = join();
    const dispatch = latest(dispatches);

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

    latest(links).close();

    await expect(result).resolves.toBe("unreachable");
    expect(latest(dispatches).close).toHaveBeenCalledOnce();
  });

  it("does not count as joined before being told who hosts", () => {
    const resolved = vi.fn();
    void join().then(resolved);

    hear(reopened);
    openChannel();

    expect(resolved).not.toHaveBeenCalled();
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
      latest(links).receive(bytes);

      expect(latest(links).send).toHaveBeenCalledWith(bytes);
      expect(listener).toHaveBeenCalledExactlyOnceWith(bytes);
    });

    it("keeps going if the dispatch server goes", async () => {
      await joined();

      listeners().closed();

      expect(latest(links).close).not.toHaveBeenCalled();
    });

    it("keeps going while the host's page is away", async () => {
      const { statuses } = await watched();

      hear({ type: "hostAway" });

      expect(statuses).toEqual(["open"]);
      expect(latest(links).close).not.toHaveBeenCalled();
    });

    it("closes both connections when left", async () => {
      const { transport, statuses } = await watched();

      await transport.close();

      expect(latest(links).close).toHaveBeenCalledOnce();
      expect(latest(dispatches).close).toHaveBeenCalledOnce();
      expect(statuses).toEqual(["open", "closed"]);
    });
  });

  describe("once the host is lost", () => {
    it("asks to be introduced again, after a wait", async () => {
      const { statuses } = await lost();
      const dispatch = latest(dispatches);

      expect(dispatch.send).not.toHaveBeenCalled();
      wait(network.reconnectDelayMs);

      expect(statuses).toEqual(["open", "reconnecting"]);
      expect(dispatch.send).toHaveBeenCalledExactlyOnceWith({
        type: "rejoin",
      });
    });

    it("sends nothing until it is back", async () => {
      const { transport } = await lost();
      hear(reopened);

      transport.send(Uint8Array.of(1));

      expect(latest(links).send).not.toHaveBeenCalled();
    });

    it("connects again once told to", async () => {
      const { transport, statuses } = await lost();
      const listener = vi.fn();
      transport.onMessage(listener);
      const old = latest(links);

      hear(reopened);
      openChannel();
      old.receive(Uint8Array.of(1));
      latest(links).receive(Uint8Array.of(2));
      wait(network.reconnectForMs);

      expect(statuses).toEqual(["open", "reconnecting", "open"]);
      expect(listener).toHaveBeenCalledExactlyOnceWith(Uint8Array.of(2));
    });

    it("connects again if the host reloads before it is noticed", async () => {
      const { statuses } = await watched();
      const old = latest(links);

      hear(reopened);
      openChannel();

      expect(statuses).toEqual(["open", "reconnecting", "open"]);
      expect(old.close).toHaveBeenCalledOnce();
    });

    it.each([
      [
        "fails",
        () => {
          latest(links).close();
        },
        network.reconnectDelayMs,
      ],
      ["takes too long", () => undefined, network.reconnectAttemptMs],
    ])("tries again when a try %s", async (_, fail, ms) => {
      await lost();
      hear(reopened);

      fail();
      wait(ms);

      expect(latest(dispatches).send).toHaveBeenCalledExactlyOnceWith({
        type: "rejoin",
      });
    });

    it("waits to hear from a host who is away", async () => {
      const { statuses } = await lost();
      hear(reopened);

      hear({ type: "hostAway" });
      wait(network.reconnectAttemptMs);

      expect(latest(dispatches).send).not.toHaveBeenCalled();
      expect(latest(links).close).toHaveBeenCalledOnce();
      expect(statuses).toEqual(["open", "reconnecting"]);
    });

    it("joins afresh if the dispatch server was lost too", async () => {
      await watched();
      listeners().closed();
      latest(links).close();

      wait(network.reconnectDelayMs);

      expect(connectDispatch).toHaveBeenCalledTimes(2);
      expect(connectDispatch).toHaveBeenLastCalledWith(
        "ws://dispatch",
        { type: "join", version: PROTOCOL_VERSION, code: CODE },
        expect.anything()
      );
    });

    it("hears nothing more from a dispatch connection it left", async () => {
      await lost();
      const old = listeners();
      old.closed();
      wait(network.reconnectDelayMs);

      old.reply(reopened);
      old.closed();
      wait(network.reconnectDelayMs);

      expect(createPeer).toHaveBeenCalledOnce();
      expect(connectDispatch).toHaveBeenCalledTimes(2);
    });

    it("tries again when the dispatch server goes meanwhile", async () => {
      await lost();

      listeners().closed();
      wait(network.reconnectDelayMs);

      expect(connectDispatch).toHaveBeenCalledTimes(2);
    });

    it("tries again after an error which may pass", async () => {
      await lost();
      const dispatch = latest(dispatches);

      hear({ type: "error", error: "hostAway" });
      wait(network.reconnectDelayMs);

      expect(dispatch.close).toHaveBeenCalledOnce();
      expect(connectDispatch).toHaveBeenCalledTimes(2);
    });

    it.each<DispatchReply>([
      { type: "error", error: "refused" },
      { type: "error", error: "locked" },
      { type: "closed" },
    ])("gives up on %o", async reply => {
      const { statuses } = await lost();

      hear(reply);
      wait(network.reconnectForMs);

      expect(statuses).toEqual(["open", "reconnecting", "closed"]);
      expect(connectDispatch).toHaveBeenCalledOnce();
    });

    it("gives up in the end", async () => {
      const { statuses } = await lost();
      const dispatch = latest(dispatches);

      wait(network.reconnectForMs);

      expect(statuses).toEqual(["open", "reconnecting", "closed"]);
      expect(dispatch.close).toHaveBeenCalledOnce();
    });
  });

  describe("asked to retry", () => {
    it("drops the connection, and makes it again", async () => {
      const { transport, statuses } = await watched();

      transport.retry?.();
      wait(network.reconnectDelayMs);

      expect(statuses).toEqual(["open", "reconnecting"]);
      expect(latest(links).close).toHaveBeenCalledOnce();
      expect(latest(dispatches).send).toHaveBeenCalledExactlyOnceWith({
        type: "rejoin",
      });
    });

    it("does nothing more while it is at it", async () => {
      const { transport, statuses } = await lost();

      transport.retry?.();

      expect(statuses).toEqual(["open", "reconnecting"]);
    });
  });

  describe("abandoned", () => {
    it.each([
      ["the caller says", (abandon?: () => void) => abandon?.()],
      [
        "the room is closed",
        () => {
          hear({ type: "closed" });
        },
      ],
    ])("keeps what is up when %s, and no more", async (_, end) => {
      const { transport, statuses } = await watched();

      end(transport.abandon);
      expect(latest(links).close).not.toHaveBeenCalled();
      transport.retry?.();
      latest(links).close();
      wait(network.reconnectForMs);

      expect(statuses).toEqual(["open", "closed"]);
      expect(connectDispatch).toHaveBeenCalledOnce();
    });

    it("is closed at once with nothing up", async () => {
      const { transport, statuses } = await lost();

      transport.abandon?.();
      await transport.close();

      expect(statuses).toEqual(["open", "reconnecting", "closed"]);
    });
  });
});
