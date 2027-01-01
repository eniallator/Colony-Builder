// Who is in the world being played.
import type { EntityId, PlayerInfo } from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { createParsers, listParser, SeriForm } from "seriform";

import { playerRowParser, type PlayerRow } from "../parsers.ts";

let list: SeriForm<{ players: PlayerRow[] }> | undefined;

export const setupPlayers = (kick: (id: EntityId) => void): void => {
  const container = getElement("#room-players");
  container.replaceChildren();
  list = new SeriForm(
    createParsers({
      players: listParser({ default: [], field: playerRowParser(kick) }),
    }),
    container,
    { query: "" }
  );
};

// Lists `players`, as `self` sees them. Only a host can remove the others.
export const showPlayers = (
  players: readonly PlayerInfo[],
  self: EntityId | undefined,
  isHost: boolean
): void => {
  const shown = list ?? raise(new Error("The player list is not set up"));
  shown.setValue(
    "players",
    players.map(player => ({
      ...player,
      canKick: isHost && player.id !== self,
    }))
  );
};
