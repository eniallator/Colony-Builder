import { typedFromEntries } from "niall-utils";

import { getDataConfig } from "../../../config/index.ts";
import type { Pos } from "../../../geometry/pos.ts";
import { unsafeTaskId } from "../../../task/types.ts";
import type { World } from "../../index.ts";
import type { EntityId } from "../types.ts";
import { itemTypes } from "#src/item/types";

export const createPlayer = (
  world: World,
  position: Pos = [0, 0]
): EntityId => {
  const { entities, player } = getDataConfig();

  return world.entities.spawn({
    type: "player",
    position,
    bounds: entities.bounds.player,
    facing: "down",
    speed: player.speed,
    inventory: {
      items: typedFromEntries(itemTypes.map(tpe => [tpe, { count: 100 }])),
    },
    taskList: { tasks: new Map(), nextId: unsafeTaskId(0), mode: "loop" },
  });
};
