import type { Tagged } from "niall-utils/core";

import { encTagged, encUuid } from "../encoding/index.ts";

// Who a player is, from one connection to the next.
export type PlayerId = Tagged<string, "PlayerId">;

export const encPlayerId = encTagged<PlayerId>(encUuid);
