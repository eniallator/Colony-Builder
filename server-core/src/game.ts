import {
  applyWorldConfigUpdate,
  createPlayer,
  defaultWorldConfig,
  encClientMessage,
  encServerMessage,
  getWorldConfig,
  MAX_MESSAGE_BYTES,
  regionsAround,
  setWorldConfig,
  THUMBNAIL_PATH,
  World,
  worldConfigUpdateOf,
  worldToRegionPos,
  type EntityId,
  type FlatColours,
  type JoinMessage,
  type PlayerId,
  type PlayerInfo,
  type Pos,
  type RegionId,
  type ServerMessage,
  type Time,
  type WorldConfig,
  type WorldConfigUpdate,
} from "@colony-builder/shared";

import { messageHandler, streamToPlayers } from "./network/index.ts";
import {
  createSaveStore,
  drawThumbnail,
  isPaintedType,
  memoryStorage,
  openSave,
  saveConfig,
  type SaveStorage,
} from "./save/index.ts";
import type { State } from "./state.ts";
import { serverSystems } from "./system/index.ts";
import { createWorldGenerator } from "./terrain/worldGenerator.ts";

export type ConnectionSend = (bytes: Uint8Array<ArrayBuffer>) => void;

// The most players connected at once.
export const MAX_PLAYERS = 32;

export interface PlayerSession {
  // False if the message couldn't be handled, and the connection should go.
  receive: (bytes: Uint8Array) => boolean;
  disconnect: () => void;
}

export interface Game {
  // Gives nothing if there is no room for another player. Only a connection
  // which says how to drop it can be kicked.
  connect: (
    connection: ConnectionSend,
    drop?: () => void
  ) => PlayerSession | undefined;
  onlinePlayers: () => PlayerInfo[];
  kick: (id: EntityId) => void;
  // Changes the config of the game as it runs, saving it and telling everyone.
  configure: (update: WorldConfigUpdate) => Promise<void>;
  tick: (time: Time) => void;
  save: () => Promise<void>;
}

/**
 * Creates the game saved in `storage`, or a new one on `config`. The config the
 * game runs on is what each player is sent. A picture of the world is saved
 * too, if there are colours to draw it in.
 */
export const createGame = async (
  storage: SaveStorage = memoryStorage(),
  config: WorldConfig = defaultWorldConfig,
  colours?: FlatColours
): Promise<Game> => {
  const saved = await openSave(storage, config);
  setWorldConfig(saved.config);
  // A player who connects before the first tick is told the time as it is.
  const now = Date.now() / 1e3;
  const state: State = {
    world: new World({ trackChanges: true }),
    time: { start: now, lastFrame: now, now, delta: 0 },
    players: new Map(),
    lastPositions: new Map(),
  };
  const store = createSaveStore(state.world, storage, saved.ids);
  const worldGenerator = createWorldGenerator(saved.config.generation.seed);
  // Every player who is connected, and where those still joining are.
  const connected = new Set<PlayerId>();
  const joining = new Map<PlayerId, Pos>();
  let savedAt = now;
  // How many connections are open, whether or not they have joined.
  let connections = 0;
  // How to drop each player who can be kicked.
  const drops = new Map<EntityId, () => void>();

  const onlinePlayers = (): PlayerInfo[] =>
    Array.from(state.players.keys(), id => ({
      id,
      character: {
        name: state.world.entities.get(id, "name"),
        appearance: state.world.entities.get(id, "appearance"),
      },
    }));

  // Tells everyone who is here.
  const announce = (): void => {
    const players = onlinePlayers();
    for (const { send } of state.players.values()) {
      send({ type: "players", players });
    }
  };

  // The regions a player at `position` has loaded.
  const regionsAt = (position: Pos): RegionId[] =>
    regionsAround(
      worldToRegionPos(position),
      getWorldConfig().world.loadedSideLength
    );

  // The picture is of the regions around where players start.
  let pictured = new Set(regionsAt(saved.config.world.spawnPos));
  // Whether the save has one, and whether it is behind the world.
  let hasPicture = (await storage.read(THUMBNAIL_PATH)) != null;
  let isStale = !hasPicture;

  const saveThumbnail = async (): Promise<void> => {
    if (colours == null || !isStale) return;
    const image = drawThumbnail(state.world, [...pictured], colours);
    // Left for later, as not all of the regions are here.
    if (image == null) return;
    isStale = false;

    // The game goes on without its picture.
    await storage
      .write(new Map([[THUMBNAIL_PATH, image]]))
      .then(() => {
        hasPicture = true;
      })
      .catch((error: unknown) => {
        isStale = true;
        console.error(error);
      });
  };

  const save = async (): Promise<void> => {
    // Drawn first, as saving drops the regions nobody is near.
    const drawing = getWorldConfig().save.thumbnailOnSave
      ? saveThumbnail()
      : undefined;
    await store.save(
      () =>
        new Set([
          ...[...state.players].flatMap(([id, { loadedRegions }]) => [
            ...loadedRegions,
            ...regionsAt(state.world.entities.get(id, "position")),
          ]),
          ...[...joining.values()].flatMap(regionsAt),
        ])
    );
    await drawing;
  };

  return {
    onlinePlayers,

    kick: id => {
      const drop = drops.get(id);
      if (drop == null) return;

      // Says why, before the connection goes.
      state.players.get(id)?.send({
        type: "error",
        error: { type: "kicked" },
      });
      drop();
    },

    configure: async update => {
      const config = applyWorldConfigUpdate(getWorldConfig(), update);
      setWorldConfig(config);
      // Where players now start may not be what is pictured.
      pictured = new Set(regionsAt(config.world.spawnPos));
      isStale = true;
      // A message takes the changeable values and nothing besides.
      const changed = worldConfigUpdateOf(update);
      for (const { send } of state.players.values()) {
        send({ type: "worldConfigUpdate", update: changed });
      }
      await saveConfig(storage, config);
    },

    connect: (connectionSend, drop) => {
      if (connections >= MAX_PLAYERS) return undefined;
      connections++;

      let identity: PlayerId | undefined;
      let playerId: EntityId | undefined;
      let isGone = false;
      const send = (message: ServerMessage): void => {
        connectionSend(encServerMessage.encode(message));
      };

      const join = async ({
        playerId: joiner,
        character: { name, appearance },
      }: JoinMessage): Promise<void> => {
        if (identity != null) return;
        if (connected.has(joiner)) {
          send({ type: "error", error: { type: "alreadyConnected" } });
          return;
        }
        identity = joiner;
        connected.add(joiner);

        const known = store.players.get(joiner);
        const position = known?.pos ?? getWorldConfig().world.spawnPos;
        joining.set(joiner, position);
        await store.load(regionsAt(position));
        // Whoever left while loading has been forgotten already.
        if (isGone) return;
        joining.delete(joiner);

        const held = known != null ? store.offline.get(known.id) : undefined;
        if (known != null && held != null) {
          playerId = known.id;
          store.offline.delete(playerId);
          state.world.entities.apply(playerId, {
            type: "create",
            components: held,
          });
          // Marks it as changed, so that it is streamed to whoever is watching.
          state.world.entities.add(playerId, "position", held.position);
        } else {
          playerId = createPlayer(state.world, position);
          store.players.set(joiner, { id: playerId, pos: position });
        }

        // As the player is now, whether or not they have been here before.
        state.world.entities.add(playerId, "name", name);
        state.world.entities.add(playerId, "appearance", appearance);

        state.world.loadWorldAround(position, worldGenerator);
        // So that a new world has one as soon as its regions are made.
        if (!hasPicture) void saveThumbnail();
        state.players.set(playerId, { send, loadedRegions: new Set() });
        send({
          type: "init",
          id: playerId,
          time: state.time,
          config: getWorldConfig(),
        });
        if (drop != null) drops.set(playerId, drop);
        announce();
      };

      const handle = (bytes: Uint8Array): void => {
        const message = encClientMessage.decode(bytes);
        if (message == null) return;

        if (message.type === "join") {
          join(message).catch((error: unknown) => {
            console.error(error);
          });
        } else if (playerId != null) {
          messageHandler(state, playerId, message);
        }
      };

      return {
        receive: bytes => {
          // Nothing more is heard from whoever has left.
          if (isGone) return true;
          if (bytes.byteLength > MAX_MESSAGE_BYTES) return false;

          // One player's bad message must not end the game.
          try {
            handle(bytes);
          } catch (error: unknown) {
            console.error(error);
            return false;
          }
          return true;
        },
        disconnect: () => {
          if (isGone) return;
          isGone = true;
          connections--;
          if (identity != null) {
            connected.delete(identity);
            joining.delete(identity);
          }
          if (playerId == null) return;

          state.players.delete(playerId);
          drops.delete(playerId);
          store.offline.set(playerId, state.world.entities.read(playerId));
          state.world.entities.despawn(playerId);
          announce();
        },
      };
    },

    tick: time => {
      state.time = time;

      state.world.simulateAround(
        Array.from(state.players.keys(), id =>
          state.world.entities.get(id, "position")
        ),
        getWorldConfig().world.simulatedSideLength
      );
      for (const system of serverSystems) system(state);

      // Before the changes are flushed, so it files what changed this tick.
      const previous = state.world.indexEntities();
      const structures = state.world.structures.flushDirtyStructures();
      const entities = state.world.entities.flushDirtyEntities();
      const terrain = new Set(state.world.terrain.flushDirtyRegions());
      streamToPlayers(
        state,
        worldGenerator,
        { previous, structures, entities },
        terrain,
        store.isReady
      );
      isStale ||=
        [...terrain, ...structures.keys()].some(id => pictured.has(id)) ||
        // Something pictured may have appeared, or gone.
        entities
          .values()
          .some(({ set, unset }) =>
            set.type != null ? isPaintedType(set.type) : unset.has("type")
          );
      store.mark({
        regions: [...terrain, ...structures.keys()],
        previous: previous.values(),
        entities: entities.keys(),
      });

      if (time.now - savedAt >= getWorldConfig().save.interval) {
        savedAt = time.now;
        save().catch((error: unknown) => {
          console.error(error);
        });
      }
    },

    save,
  };
};
