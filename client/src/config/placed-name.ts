import type { PlacedKind } from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import { getClientConfig } from "./holder.ts";

// What the player reads a kind of placed thing as.
export const placedName = (kind: PlacedKind): string => {
  const { localisation } = getClientConfig();
  switch (kind.domain) {
    case "entity":
      return localisation.entities[kind.type];

    case "structure":
    case "pump":
      return localisation.structures[kind.type];

    case "port":
      return localisation.items[`${kind.type}_port`];

    default:
      return checkExhausted(kind);
  }
};
