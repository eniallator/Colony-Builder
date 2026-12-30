import type { RawPassword, RoomCode } from "@colony-builder/shared";

import type { SavedWorld } from "../../worlds/index.ts";

// What the player has chosen to play.
export type GameChoice =
  // A world is opened to others from the start if `host` is given.
  | {
      type: "world";
      world: SavedWorld;
      host?: { password: RawPassword | undefined };
    }
  | { type: "server"; host: string }
  | { type: "room"; code: RoomCode; password: RawPassword | undefined };
