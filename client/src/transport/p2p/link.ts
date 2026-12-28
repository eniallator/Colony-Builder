import { isInstance } from "deep-guards";

import { getClientConfig } from "../../config/index.ts";
import { messageAssembler, splitMessage } from "./chunks.ts";

const isArrayBuffer = isInstance(ArrayBuffer);
const isMessageEvent = isInstance(MessageEvent);

// What a link needs of a connection and of a channel on it.
export interface LinkConnection {
  connectionState: RTCPeerConnectionState;
  close: () => void;
  addEventListener: (type: string, listener: () => void) => void;
}

export interface LinkChannel {
  readyState: RTCDataChannelState;
  bufferedAmount: number;
  bufferedAmountLowThreshold: number;
  binaryType: BinaryType;
  send: (chunk: Uint8Array<ArrayBuffer>) => void;
  addEventListener: (type: string, listener: (event: Event) => void) => void;
}

// Whole messages to and from the other end of a data channel.
export interface Link {
  send: (bytes: Uint8Array) => void;
  onMessage: (listener: (bytes: Uint8Array<ArrayBuffer>) => void) => void;
  onClose: (listener: () => void) => void;
  isOpen: () => boolean;
  // Ends the connection the channel is on.
  close: () => void;
}

export const channelLink = (
  connection: LinkConnection,
  channel: LinkChannel,
  maxReceivedBytes: number
): Link => {
  const { chunkBytes, bufferedBytes } = getClientConfig().network;
  const assemble = messageAssembler(maxReceivedBytes);
  const waiting: Uint8Array<ArrayBuffer>[] = [];
  const messageListeners: ((bytes: Uint8Array<ArrayBuffer>) => void)[] = [];
  const closeListeners: (() => void)[] = [];
  let isClosed = false;

  const close = () => {
    if (isClosed) return;
    isClosed = true;
    connection.close();
    for (const listener of closeListeners) listener();
  };

  // Sends what is waiting, until the channel has enough to be getting on with.
  const flush = () => {
    while (
      channel.readyState === "open" &&
      channel.bufferedAmount < bufferedBytes
    ) {
      const chunk = waiting.shift();
      if (chunk == null) return;
      channel.send(chunk);
    }
  };

  channel.binaryType = "arraybuffer";
  channel.bufferedAmountLowThreshold = Math.floor(bufferedBytes / 2);
  channel.addEventListener("bufferedamountlow", flush);
  channel.addEventListener("open", flush);
  channel.addEventListener("close", close);
  connection.addEventListener("connectionstatechange", () => {
    if (connection.connectionState === "failed") close();
  });
  channel.addEventListener("message", event => {
    if (!isMessageEvent(event) || !isArrayBuffer(event.data)) return;

    const message = assemble(new Uint8Array(event.data));
    if (message === "tooBig") close();
    else if (message != null) {
      for (const listener of messageListeners) listener(message);
    }
  });

  return {
    send: bytes => {
      waiting.push(...splitMessage(bytes, chunkBytes));
      flush();
    },
    onMessage: listener => {
      messageListeners.push(listener);
    },
    onClose: listener => {
      closeListeners.push(listener);
    },
    isOpen: () => !isClosed && channel.readyState === "open",
    close,
  };
};
