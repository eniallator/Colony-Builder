// The sprites which are put together from layers as the game draws them.

import { tuple } from "niall-utils/core";

import type {
  AtlasJson,
  ComposedSpriteJson,
} from "../../../shared/src/atlas/json.ts";
import { unsafeLookName } from "../../../shared/src/atlas/look.ts";
import { FACINGS } from "../../../shared/src/geometry/facing.ts";
import { playerLook } from "./character.ts";

// What a player can be doing with their hands, each with its own layers.
const OVERLAYS = ["gather", "process"];

export const PLAYER = unsafeLookName("player");

export const COMPOSED: AtlasJson["composed"] = {
  looks: { [PLAYER]: playerLook() },
  sprites: Object.fromEntries<ComposedSpriteJson>(
    FACINGS.flatMap(view => [
      tuple(`player_${view}`, { look: PLAYER, view }),
      ...OVERLAYS.map(overlay =>
        tuple(`player_${overlay}_${view}`, { look: PLAYER, view, overlay })
      ),
    ])
  ),
};
