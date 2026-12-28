import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultClientConfig, setClientConfig } from "../../config/index.ts";
import { channelLink } from "./link.ts";

// A message is split into its bytes, one to a piece.
vi.mock("./chunks.ts", () => ({
  splitMessage: (bytes: Uint8Array) =>
    Array.from(bytes, byte => Uint8Array.of(byte)),
  messageAssembler: () => (chunk: Uint8Array) => {
    if (chunk[0] === 0) return undefined;
    return chunk[0] === 255 ? "tooBig" : chunk;
  },
}));

const BUFFERED = 4;

class FakeChannel extends EventTarget {
  readyState: RTCDataChannelState = "open";
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  binaryType: BinaryType = "blob";
  // Everything sent stays buffered.
  readonly send = vi.fn((chunk: Uint8Array) => {
    this.bufferedAmount += chunk.length * 2;
  });

  receive(byte: number) {
    this.dispatchEvent(
      new MessageEvent("message", { data: Uint8Array.of(byte).buffer })
    );
  }
}

class FakeConnection extends EventTarget {
  connectionState: RTCPeerConnectionState = "connected";
  readonly close = vi.fn();
}

const link = () => {
  const channel = new FakeChannel();
  const connection = new FakeConnection();
  const made = channelLink(connection, channel, 100);
  const onMessage = vi.fn();
  const onClose = vi.fn();
  made.onMessage(onMessage);
  made.onClose(onClose);
  return { link: made, channel, connection, onMessage, onClose };
};

beforeEach(() => {
  setClientConfig({
    ...defaultClientConfig,
    network: {
      ...defaultClientConfig.network,
      bufferedBytes: BUFFERED,
    },
  });
});

describe("channelLink", () => {
  it("asks for bytes, and to hear when half the buffer has gone", () => {
    const { channel } = link();

    expect(channel.binaryType).toBe("arraybuffer");
    expect(channel.bufferedAmountLowThreshold).toBe(BUFFERED / 2);
  });

  it("holds back pieces while the channel has enough", () => {
    const { link: made, channel } = link();

    made.send(Uint8Array.of(1, 2, 3, 4));
    expect(channel.send).toHaveBeenCalledTimes(2);

    channel.bufferedAmount = 0;
    channel.dispatchEvent(new Event("bufferedamountlow"));

    expect(channel.send).toHaveBeenCalledTimes(4);
  });

  it("holds what is sent before the channel opens", () => {
    const { link: made, channel } = link();
    channel.readyState = "connecting";

    made.send(Uint8Array.of(1));
    expect(channel.send).not.toHaveBeenCalled();
    expect(made.isOpen()).toBe(false);

    channel.readyState = "open";
    channel.dispatchEvent(new Event("open"));

    expect(channel.send).toHaveBeenCalledOnce();
    expect(made.isOpen()).toBe(true);
  });

  it("passes on each message once it is whole", () => {
    const { channel, onMessage } = link();

    channel.receive(0);
    channel.receive(7);
    channel.dispatchEvent(new MessageEvent("message", { data: "text" }));
    channel.dispatchEvent(new Event("message"));

    expect(onMessage).toHaveBeenCalledExactlyOnceWith(Uint8Array.of(7));
  });

  it("closes on a message which is too big", () => {
    const { channel, connection, onMessage, onClose } = link();

    channel.receive(255);

    expect(connection.close).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("says once that it has closed", () => {
    const { link: made, channel, connection, onClose } = link();

    made.close();
    channel.dispatchEvent(new Event("close"));

    expect(connection.close).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(made.isOpen()).toBe(false);
  });

  it("closes when the connection fails, and not before", () => {
    const { connection, onClose } = link();

    connection.connectionState = "disconnected";
    connection.dispatchEvent(new Event("connectionstatechange"));
    expect(onClose).not.toHaveBeenCalled();

    connection.connectionState = "failed";
    connection.dispatchEvent(new Event("connectionstatechange"));

    expect(onClose).toHaveBeenCalledOnce();
  });
});
