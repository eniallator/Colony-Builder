import { Vector } from "vectyped";

import { getDataConfig } from "../../config/index.ts";
import { unsafeTaskId } from "../../task/types.ts";
import type { World } from "../index.ts";
import type { EntityId } from "./types.ts";

export const createPlayer = (
  world: World,
  position: Vector<2> = Vector.zero(2)
): EntityId =>
  world.entities.spawn({
    type: "player",
    position,
    bounds: getDataConfig().entities.bounds.player,
    facing: "down",
    speed: getDataConfig().player.speed,
    inventory: { items: { robot: { count: 1 } } },
    taskList: {
      tasks: new Map(),
      nextId: unsafeTaskId(0),
      mode: "loop",
    },
  });
