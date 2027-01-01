import type {
  ConnectionId,
  PublicHostId,
  RoomCode,
} from "@little-foundry/shared";

import type { HashedPassword, HashedToken } from "../types.ts";

// Where rooms are kept. All of it is async, so that it can live elsewhere.
export interface Room {
  code: RoomCode;
  hostConnectionId: ConnectionId;
  publicHostId: PublicHostId;
  version: number;
  passwordHash: HashedPassword | undefined;
  inviteHash: HashedToken;
  // Whether nobody else is to be let in.
  isLocked: boolean;
  // Whether the host has gone, and may yet come back.
  isHostAway: boolean;
}

// What may change about a room once it is made.
export type RoomChanges = Partial<
  Omit<Room, "code" | "publicHostId" | "version">
>;

export interface RoomStore {
  // False if the code is already taken.
  create: (room: Room) => Promise<boolean>;
  get: (code: RoomCode) => Promise<Room | undefined>;
  findByInvite: (inviteHash: HashedToken) => Promise<Room | undefined>;
  update: (code: RoomCode, changes: RoomChanges) => Promise<void>;
  // Puts off the room expiring.
  keepAlive: (code: RoomCode) => Promise<void>;
  // Gives the guests who were in it.
  delete: (code: RoomCode) => Promise<ConnectionId[]>;
  addGuest: (code: RoomCode, guestId: ConnectionId) => Promise<void>;
  removeGuest: (code: RoomCode, guestId: ConnectionId) => Promise<void>;
  guestsOf: (code: RoomCode) => Promise<ConnectionId[]>;
  isGuest: (code: RoomCode, guestId: ConnectionId) => Promise<boolean>;
}

export interface Limiter {
  // Takes one of the attempts allowed, or gives false if there are none left.
  take: (key: string) => Promise<boolean>;
  // Returns an attempt which shouldn't count.
  give: (key: string) => Promise<void>;
}
