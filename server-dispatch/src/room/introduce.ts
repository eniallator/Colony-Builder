import type { ConnectionId } from "@little-foundry/shared";

import type { Services } from "./types.ts";

// Tells a host of a guest who is about to connect.
export const introduce = async (
  { broker, ice }: Services,
  hostId: ConnectionId,
  guestId: ConnectionId
): Promise<void> => {
  await broker.publish(hostId, {
    type: "guest",
    id: guestId,
    iceServers: await ice.issue(hostId),
  });
};

// Has a guest already let in connect to the host, who hears of them first.
export const reintroduce = async (
  services: Services,
  hostId: ConnectionId,
  guestId: ConnectionId
): Promise<void> => {
  await introduce(services, hostId, guestId);
  await services.broker.publish(guestId, {
    type: "reopened",
    iceServers: await services.ice.issue(guestId),
  });
};
