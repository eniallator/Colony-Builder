import type { DispatchReply } from "@colony-builder/shared";

export type Deliver = (message: DispatchReply) => void;

// Reaches a connection, whichever server it is held by.
export interface Broker {
  // Gives the way to stop listening.
  subscribe: (id: string, deliver: Deliver) => Promise<() => Promise<void>>;
  publish: (id: string, message: DispatchReply) => Promise<void>;
}
