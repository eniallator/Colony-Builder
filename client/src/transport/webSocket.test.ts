import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { connectWebSocket } from "./webSocket.ts";

class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static instances: FakeSocket[] = [];

  readonly send = vi.fn<(bytes: Uint8Array) => void>();
  readonly close = vi.fn();

  binaryType = "";
  readyState = FakeSocket.CONNECTING;
  readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
    FakeSocket.instances.push(this);
  }
}

const lastSocket = () =>
  FakeSocket.instances.at(-1) ?? raise(new Error("No socket was opened"));

const message = (data: unknown) => new MessageEvent("message", { data });

beforeEach(() => {
  FakeSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeSocket);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("connectWebSocket", () => {
  it("receives binary data as array buffers", () => {
    connectWebSocket("host.test");

    expect(lastSocket().binaryType).toBe("arraybuffer");
  });

  it.each([
    ["http:", "ws"],
    ["https:", "wss"],
  ])("connects to the host from a %s page over %s", (protocol, scheme) => {
    vi.stubGlobal("location", { protocol });

    connectWebSocket("host.test:1234");

    expect(lastSocket().url).toBe(`${scheme}://host.test:1234`);
  });

  it("disconnects when closed", async () => {
    const transport = connectWebSocket("host.test");

    await transport.close();

    expect(lastSocket().close).toHaveBeenCalledOnce();
  });

  describe("send", () => {
    it("passes the bytes to an open socket", () => {
      const bytes = Uint8Array.of(1, 2, 3);
      const transport = connectWebSocket("host.test");
      lastSocket().readyState = FakeSocket.OPEN;

      transport.send(bytes);

      expect(lastSocket().send).toHaveBeenCalledExactlyOnceWith(bytes);
    });

    it("drops the bytes while the socket is not open", () => {
      const transport = connectWebSocket("host.test");

      transport.send(Uint8Array.of(1, 2, 3));

      expect(lastSocket().send).not.toHaveBeenCalled();
    });
  });

  describe("onStatusChange", () => {
    it.each([
      [FakeSocket.CONNECTING, "connecting"],
      [FakeSocket.OPEN, "open"],
      [FakeSocket.CLOSED, "closed"],
    ] as const)(
      "reports a socket in state %i as %s, when given the listener",
      (readyState, status) => {
        const listener = vi.fn();
        const transport = connectWebSocket("host.test");
        lastSocket().readyState = readyState;

        transport.onStatusChange(listener);

        expect(listener).toHaveBeenCalledExactlyOnceWith(status);
      }
    );

    it("reports when the socket opens, then when it closes", () => {
      const listener = vi.fn();
      connectWebSocket("host.test").onStatusChange(listener);
      listener.mockClear();

      lastSocket().dispatchEvent(new Event("open"));
      lastSocket().dispatchEvent(new Event("close"));

      expect(listener.mock.calls).toEqual([["open"], ["closed"]]);
    });
  });

  describe("onMessage", () => {
    it("passes received bytes to the listener", () => {
      const listener = vi.fn();
      connectWebSocket("host.test").onMessage(listener);
      const bytes = Uint8Array.of(4, 5);

      lastSocket().dispatchEvent(message(bytes.buffer));

      expect(listener).toHaveBeenCalledExactlyOnceWith(bytes);
    });

    it("ignores messages that are not binary", () => {
      const listener = vi.fn();
      connectWebSocket("host.test").onMessage(listener);

      lastSocket().dispatchEvent(message("hello"));

      expect(listener).not.toHaveBeenCalled();
    });
  });
});
