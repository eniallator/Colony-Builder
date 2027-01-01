import { isInstance } from "deep-guards";

import { isGuestReply, type GuestRequest } from "../../../worker/protocol.ts";
import type { Link } from "./link.ts";

const isBytes = isInstance(Uint8Array<ArrayBuffer>);
const isMessageEvent = isInstance(MessageEvent);

// What the bridge needs of the worker's port.
export interface BridgePort {
  postMessage: (message: unknown, transfer: ArrayBuffer[]) => void;
  addEventListener: (type: string, listener: (event: Event) => void) => void;
  start: () => void;
  close: () => void;
}

/**
 * Carries everything between a guest and the port the game worker serves them
 * on. `removed` is called if the game puts them out.
 */
export const bridgeGuest = (
  link: Link,
  port: BridgePort,
  removed: () => void
): void => {
  link.onMessage(bytes => {
    port.postMessage(bytes, [bytes.buffer]);
  });
  link.onClose(() => {
    const leave: GuestRequest = { type: "leave" };
    port.postMessage(leave, []);
    port.close();
  });
  port.addEventListener("message", event => {
    if (!isMessageEvent(event)) return;

    const data: unknown = event.data;
    if (isBytes(data)) link.send(data);
    else if (isGuestReply(data)) {
      removed();
      link.close();
    }
  });
  port.start();
};
