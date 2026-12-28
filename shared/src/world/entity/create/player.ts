import { tuple } from "niall-utils/core";
import { typedFromEntries, typedToEntries } from "niall-utils/data";

import { getWorldConfig } from "../../../config/index.ts";
import type { Pos } from "../../../geometry/pos.ts";
import { unsafeTaskId } from "../../../task/types.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";

export const createPlayer = (
  world: World,
  position: Pos = [0, 0]
): EntityId => {
  const { entities, player } = getWorldConfig();

  return world.entities.spawn({
    type: "player",
    position,
    bounds: entities.bounds.player,
    facing: "down",
    speed: player.speed,
    inventory: {
      items: typedFromEntries(
        typedToEntries(player.startingInventory).map(([type, count = 0]) =>
          tuple(type, { count })
        )
      ),
    },
    taskList: { tasks: new Map(), nextId: unsafeTaskId(0), mode: "loop" },
  });
};
