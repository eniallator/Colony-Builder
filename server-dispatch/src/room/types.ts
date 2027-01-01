import type {
  ConnectionId,
  DispatchError,
  DispatchRequest,
  MemberRequest,
} from "@colony-builder/shared";

import type { Broker, Deliver } from "../broker/index.ts";
import type { IceServerProvider } from "../ice.ts";
import type { Limiter, RoomStore } from "../store/index.ts";

// What rooms are run with.
export interface Services {
  store: RoomStore;
  broker: Broker;
  limiter: Limiter;
  ice: IceServerProvider;
  codeLength: number;
  roomTtlMs: number;
  hostGraceMs: number;
}

export interface Connection {
  id: ConnectionId;
  // Where it is from, which failed joins are counted against.
  address: string;
  send: Deliver;
}

export type Request<T extends DispatchRequest["type"]> = Extract<
  DispatchRequest,
  { type: T }
>;

// A connection's place in a room.
export interface Member {
  handle: (request: MemberRequest) => Promise<void>;
  // The connection has gone.
  leave: () => Promise<void>;
}

export interface RoomConnection extends Connection {
  fail: (error: DispatchError) => void;
  // Gives the connection its place in a room, or takes it away.
  enter: (member: Member | undefined) => void;
}
