import type { ConnectionId } from "@colony-builder/shared";

import type { Broker, Deliver } from "./types.ts";

export const memoryBroker = (): Broker => {
  const listeners = new Map<ConnectionId, Deliver>();

  return {
    subscribe: (id, deliver) => {
      listeners.set(id, deliver);
      return Promise.resolve(() => {
        listeners.delete(id);
        return Promise.resolve();
      });
    },
    publish: (id, message) => {
      listeners.get(id)?.(message);
      return Promise.resolve();
    },
  };
};
