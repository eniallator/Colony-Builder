// Where rooms are kept. All of it is async, so that it can live elsewhere.
export interface Room {
  code: string;
  hostId: string;
  version: number;
  passwordHash: string | undefined;
  inviteHash: string;
}

export interface RoomStore {
  // False if the code is already taken.
  create: (room: Room) => Promise<boolean>;
  get: (code: string) => Promise<Room | undefined>;
  findByInvite: (inviteHash: string) => Promise<Room | undefined>;
  // Puts off the room expiring.
  keepAlive: (code: string) => Promise<void>;
  // Gives the guests who were in it.
  delete: (code: string) => Promise<string[]>;
  addGuest: (code: string, guestId: string) => Promise<void>;
  removeGuest: (code: string, guestId: string) => Promise<void>;
  isGuest: (code: string, guestId: string) => Promise<boolean>;
}

export interface Limiter {
  // Takes one of the attempts allowed, or gives false if there are none left.
  take: (key: string) => Promise<boolean>;
  // Returns an attempt which shouldn't count.
  give: (key: string) => Promise<void>;
}
