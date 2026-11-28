import type {
  ClientMessage,
  EntityId,
  Task,
  World,
} from "@colony-builder/shared";
import { checkExhausted, raise } from "niall-utils/core";

import type { State } from "../state.ts";
import { isValidTask } from "../task/index.ts";

/** Replaces the entity's tasks with `task`, unless it can't be carried out. */
const orderTask = (world: World, id: EntityId, task: Task): void => {
  if (!isValidTask(world, task)) return;

  world.entities.add(id, "taskList", {
    ...world.entities.get(id, "taskList"),
    tasks: [task],
  });
};

export const messageHandler = (
  state: State,
  playerId: EntityId,
  message: ClientMessage
): void => {
  switch (message.type) {
    case "unload": {
      const playerState =
        state.players.get(playerId) ??
        raise(new Error(`Player ${playerId} not found`));

      playerState.loadedRegions = playerState.loadedRegions.difference(
        new Set(message.ids)
      );
      break;
    }

    case "unloadEntities": {
      const playerState =
        state.players.get(playerId) ??
        raise(new Error(`Player ${playerId} not found`));

      playerState.loadedEntities = playerState.loadedEntities.difference(
        new Set(message.ids)
      );
      break;
    }

    case "move": {
      state.world.entities.add(playerId, "destination", message.position);
      state.world.entities.get(playerId, "taskList").tasks.length = 0;
      break;
    }

    case "placeTile": {
      state.world.terrain.addTile(
        message.position.x(),
        message.position.y(),
        message.tile
      );
      state.world.entities.get(playerId, "taskList").tasks.length = 0;
      break;
    }

    case "gatherTile": {
      orderTask(state.world, playerId, {
        type: "gatherTile",
        target: message.position,
        endsAt: undefined,
      });
      break;
    }

    case "gatherEntity": {
      orderTask(state.world, playerId, {
        type: "gatherEntity",
        id: message.id,
        endsAt: undefined,
      });
      break;
    }

    case "gatherStructure": {
      orderTask(state.world, playerId, {
        type: "gatherStructure",
        regionId: message.regionId,
        subRegionId: message.subRegionId,
        endsAt: undefined,
      });
      break;
    }

    default:
      return checkExhausted(message);
  }
};
