import { raise } from "niall-utils/core";
import { describe, expect, it, vi } from "vitest";

import { bridgeGuest } from "./bridge.ts";

const bridge = () => {
  const link = {
    send: vi.fn(),
    onMessage:
      vi.fn<(listener: (bytes: Uint8Array<ArrayBuffer>) => void) => void>(),
    onClose: vi.fn<(listener: () => void) => void>(),
    isOpen: vi.fn(() => true),
    close: vi.fn(),
  };
  const port = Object.assign(new EventTarget(), {
    postMessage: vi.fn(),
    start: vi.fn(),
    close: vi.fn(),
  });
  const removed = vi.fn();
  bridgeGuest(link, port, removed);

  const [onMessage] =
    link.onMessage.mock.lastCall ?? raise(new Error("Nothing is heard"));
  const [onClose] =
    link.onClose.mock.lastCall ?? raise(new Error("No close listener"));
  const say = (data: unknown) => {
    port.dispatchEvent(new MessageEvent("message", { data }));
  };
  return { link, port, removed, say, onMessage, onClose };
};

describe("bridgeGuest", () => {
  it("listens to the port", () => {
    expect(bridge().port.start).toHaveBeenCalledOnce();
  });

  it("hands what the guest sends to the worker, without copying it", () => {
    const { port, onMessage } = bridge();
    const bytes = new Uint8Array(new ArrayBuffer(2));

    onMessage(bytes);

    expect(port.postMessage).toHaveBeenCalledExactlyOnceWith(bytes, [
      bytes.buffer,
    ]);
  });

  it("sends the guest what the worker says", () => {
    const { link, port, say } = bridge();
    const bytes = Uint8Array.of(3);

    say(bytes);
    say("other");
    port.dispatchEvent(new Event("message"));

    expect(link.send).toHaveBeenCalledExactlyOnceWith(bytes);
    expect(link.close).not.toHaveBeenCalled();
  });

  it("closes the link of a guest the worker drops", () => {
    const { link, removed, say } = bridge();

    say({ type: "dropped", reason: "full" });

    expect(removed).toHaveBeenCalledOnce();
    expect(link.close).toHaveBeenCalledOnce();
  });

  it("tells the worker when the guest has gone", () => {
    const { port, onClose } = bridge();

    onClose();

    expect(port.postMessage).toHaveBeenCalledExactlyOnceWith(
      { type: "leave" },
      []
    );
    expect(port.close).toHaveBeenCalledOnce();
  });
});
