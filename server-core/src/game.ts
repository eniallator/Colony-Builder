import {
  createPlayer,
  defaultDataConfig,
  encClientMessage,
  encServerMessage,
  setDataConfig,
  World,
  type DataConfig,
  type ServerMessage,
  type WorldGenerator,
} from "@colony-builder/shared";

import { messageHandler } from "./message/handler.ts";
import type { State } from "./state.ts";
import { streamToPlayers } from "./stream.ts";
import { serverSystems } from "./system.ts";
import { createWorldGenerator } from "./terrain/worldGenerator.ts";

export interface Connection {
  send: (bytes: Uint8Array<ArrayBuffer>) => void;
}

export interface PlayerSession {
  receive: (bytes: Uint8Array) => void;
  disconnect: () => void;
}

export interface Game {
  connect: (connection: Connection) => PlayerSession;
  tick: (dt: number) => void;
}

const randomSeed = (): string => Math.random().toString(36).slice(2);

/**
 * Creates a game from a `worldGenerator`. The `config` is what the game runs
 * on and what each player is sent.
 */
export const createGame = (
  worldGenerator: WorldGenerator = createWorldGenerator(randomSeed()),
  config: DataConfig = defaultDataConfig
): Game => {
  setDataConfig(config);
  const state: State = {
    world: new World({ trackChanges: true }),
    time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
    players: new Map(),
    lastPositions: new Map(),
  };

  state.world.loadWorld(0, 0, worldGenerator);

  return {
    connect: connection => {
      const playerId = createPlayer(state.world);
      const send = (message: ServerMessage): void => {
        connection.send(encServerMessage.encode(message));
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

    tick: dt => {
      state.time.lastFrame = state.time.now;
      state.time.delta = Math.min(dt, config.time.maxDelta);
      state.time.now += state.time.delta;

      for (const system of serverSystems) system(state);

      const dirtyRegions = new Set(state.world.flushAllDirtyRegions());
      const dirtyEntities = new Set(state.world.entities.flushDirtyEntities());
      state.players.forEach(player => {
        player.loadedRegions = player.loadedRegions.difference(dirtyRegions);
      });

      streamToPlayers(state, worldGenerator, dirtyEntities);
    },
  };
};
