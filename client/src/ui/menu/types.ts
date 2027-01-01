import type { RawPassword, RawToken, RoomCode } from "@little-foundry/shared";

import type { SavedWorld } from "../../worlds/index.ts";

// What the player has chosen to play.
export type GameChoice =
  | { type: "world"; world: SavedWorld }
  | { type: "server"; host: string }
  | { type: "room"; code: RoomCode; password: RawPassword | undefined }
  | { type: "invite"; token: RawToken };
