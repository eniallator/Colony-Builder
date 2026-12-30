import type { ConnectionId, DispatchReply } from "@colony-builder/shared";

export type Deliver = (message: DispatchReply) => void;

// Reaches a connection, whichever server it is held by.
export interface Broker {
  // Gives the way to stop listening.
  subscribe: (
    id: ConnectionId,
    deliver: Deliver
  ) => Promise<() => Promise<void>>;
  publish: (id: ConnectionId, message: DispatchReply) => Promise<void>;
}
