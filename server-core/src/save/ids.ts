import {
  encEntityId,
  encMapOf,
  encObjectOf,
  encPlayerId,
  encPos,
  type EncodableType,
} from "@colony-builder/shared";

export const IDS_PATH = "ids.data";

export const encIds = encObjectOf({
  nextEntityId: encEntityId,
  // The entity of each player, and where it was last.
  players: encMapOf(encPlayerId, encObjectOf({ pos: encPos, id: encEntityId })),
});
export type Ids = EncodableType<typeof encIds>;
