import {
  createPlayer,
  defaultDataConfig,
  encClientMessage,
  encServerMessage,
  setDataConfig,
  World,
  type DataConfig,
  type ServerMessage,
  type Time,
  type WorldGenerator,
} from "@colony-builder/shared";

import { messageHandler, streamToPlayers } from "./network/index.ts";
import type { State } from "./state.ts";
import { serverSystems } from "./system/index.ts";
import { createWorldGenerator } from "./terrain/worldGenerator.ts";

export type ConnectionSend = (bytes: Uint8Array<ArrayBuffer>) => void;

export interface PlayerSession {
  receive: (bytes: Uint8Array) => void;
  disconnect: () => void;
}

export interface Game {
  connect: (connection: ConnectionSend) => PlayerSession;
  tick: (time: Time) => void;
}

/**
 * Creates a game from a `worldGenerator`. The `config` is what the game runs
 * on and what each player is sent.
 */
export const createGame = (
  worldGenerator: WorldGenerator = createWorldGenerator(
    Math.random().toString(36).slice(2)
  ),
  config: DataConfig = defaultDataConfig
): Game => {
  setDataConfig(config);
  // A player who connects before the first tick is told the time as it is.
  const now = Date.now() / 1000;
  const state: State = {
    world: new World({ trackChanges: true }),
    time: { start: now, lastFrame: now, now, delta: 0 },
    players: new Map(),
    lastPositions: new Map(),
  };

  state.world.loadWorld([0, 0], worldGenerator);

  return {
    connect: connectionSend => {
      const playerId = createPlayer(state.world);
      const send = (message: ServerMessage): void => {
        connectionSend(encServerMessage.encode(message));
      };

      state.players.set(playerId, {
        send,
        loadedRegions: new Set(),
        loadedEntities: new Set(),
      });
      send({ type: "init", id: playerId, time: state.time, config });

      return {
        receive: bytes => {
          const message = encClientMessage.decode(bytes);
          if (message != null) messageHandler(state, playerId, message);
        },
        disconnect: () => {
          state.players.delete(playerId);
          state.world.entities.despawn(playerId);
        },
      };
    },

    tick: time => {
      state.time = time;

      for (const system of serverSystems) system(state);

      // Before the changes are flushed, so it files what changed this tick.
      state.world.indexEntities();
      const dirtyRegions = new Set(state.world.flushAllDirtyRegions());
      const dirtyEntities = new Set(state.world.entities.flushDirtyEntities());
      state.players.forEach(player => {
        const kept = player.loadedRegions.difference(dirtyRegions);
        // Regions to send again are found by going through them all.
        if (kept.size < player.loadedRegions.size) {
          player.cameraRegion = undefined;
        }
        player.loadedRegions = kept;
      });

      streamToPlayers(state, worldGenerator, dirtyEntities);
    },
  };
};
