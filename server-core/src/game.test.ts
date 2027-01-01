import {
  defaultWorldConfig,
  encClientMessage,
  encServerMessage,
  getWorldConfig,
  MAX_MESSAGE_BYTES,
  regionPosToId,
  regionsAround,
  THUMBNAIL_PATH,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  uuidV7,
  worldPosToRegionIds,
  worldToRegionPos,
  type Character,
  type ClientMessage,
  type PlayerId,
  type PlayerInfo,
  type Pos,
  type RegionId,
  type ServerMessage,
  type World,
  type WorldConfig,
} from "@colony-builder/shared";
import {
  flatGenerator,
  testCharacter,
  timeStep,
} from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createGame,
  MAX_PLAYERS,
  type ConnectionSend,
  type Game,
} from "./game.ts";
import { messageHandler, streamToPlayers } from "./network/index.ts";
import {
  createSaveStore,
  drawThumbnail,
  isPaintedType,
  memoryStorage,
  openSave,
  saveConfig,
  type Ids,
  type SaveStorage,
  type SaveStore,
} from "./save/index.ts";
import type { State } from "./state.ts";
import { serverSystems } from "./system/index.ts";
import { createWorldGenerator } from "./terrain/worldGenerator.ts";

// What streaming, saving, the systems and the terrain do is not under test here.
vi.mock("./network/index.ts", () => ({
  messageHandler: vi.fn(),
  streamToPlayers: vi.fn(),
}));
vi.mock("./save/index.ts", () => ({
  createSaveStore: vi.fn(),
  drawThumbnail: vi.fn(),
  isPaintedType: vi.fn(),
  memoryStorage: vi.fn(),
  openSave: vi.fn(),
  saveConfig: vi.fn(),
}));
vi.mock("./system/index.ts", () => ({ serverSystems: [vi.fn(), vi.fn()] }));
vi.mock("./terrain/worldGenerator.ts", () => ({
  createWorldGenerator: vi.fn(),
}));

const fakeStore = () => {
  const players: Ids["players"] = new Map();
  return {
    players,
    offline: new Map(),
    isReady: vi.fn<SaveStore["isReady"]>(() => true),
    load: vi.fn<SaveStore["load"]>(() => Promise.resolve()),
    mark: vi.fn<SaveStore["mark"]>(),
    save: vi.fn<SaveStore["save"]>(() => Promise.resolve()),
  };
};

let store = fakeStore();
const storage = {
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
};

beforeEach(() => {
  store = fakeStore();
  vi.mocked(messageHandler).mockReset();
  vi.mocked(streamToPlayers).mockReset();
  vi.mocked(createSaveStore).mockReset().mockReturnValue(store);
  vi.mocked(memoryStorage).mockReset().mockReturnValue(storage);
  vi.mocked(openSave)
    .mockReset()
    .mockImplementation((_, config) =>
      Promise.resolve({
        config,
        ids: { nextEntityId: unsafeEntityId(0), players: new Map() },
      })
    );
  vi.mocked(createWorldGenerator).mockReset().mockReturnValue(flatGenerator);
  vi.mocked(drawThumbnail).mockReset();
  vi.mocked(saveConfig).mockReset();
  for (const system of serverSystems) vi.mocked(system).mockReset();
});

// A connection which decodes whatever it is sent.
const connection = () => {
  const received: ServerMessage[] = [];
  // Who it has been told is here, kept apart from everything else.
  const lists: PlayerInfo[][] = [];
  const send: ConnectionSend = bytes => {
    const message =
      encServerMessage.decode(bytes) ??
      raise(new Error("Could not decode a message"));
    if (message.type === "players") lists.push(message.players);
    else received.push(message);
  };
  return { received, lists, send };
};

const playerIdOf = (received: ServerMessage[]) => {
  const [init] = received;
  return init?.type === "init" ? init.id : raise(new Error("No init"));
};

const newPlayerId = () => uuidV7() as PlayerId;

const messageOf = (message: ClientMessage) => encClientMessage.encode(message);

const joinOf = (playerId: PlayerId, character: Character = testCharacter) =>
  messageOf({ type: "join", playerId, character });

// A connection the game has room for.
const connectTo = (game: Game, send: ConnectionSend = connection().send) =>
  game.connect(send) ?? raise(new Error("Turned away"));

// A session which has asked to play, and been let in.
const join = async (game: Game, playerId: PlayerId = newPlayerId()) => {
  const { received, send } = connection();
  const session = connectTo(game, send);
  session.receive(joinOf(playerId));
  await vi.waitFor(() => {
    expect(received).not.toHaveLength(0);
  });
  return { received, session, id: playerIdOf(received) };
};

// The state which the game passes to streaming, as of the last tick.
const stateOf = (): State =>
  vi.mocked(streamToPlayers).mock.lastCall?.[0] ??
  raise(new Error("Nothing was streamed"));

const configWith = (overrides: Partial<WorldConfig>): WorldConfig => ({
  ...defaultWorldConfig,
  ...overrides,
});

describe("createGame", () => {
  describe("the save", () => {
    it("is opened from the storage it is given", async () => {
      await createGame(storage, defaultWorldConfig);

      expect(openSave).toHaveBeenCalledExactlyOnceWith(
        storage,
        defaultWorldConfig
      );
      expect(memoryStorage).not.toHaveBeenCalled();
    });

    it("is kept in memory by default", async () => {
      await createGame();

      expect(openSave).toHaveBeenCalledExactlyOnceWith(
        storage,
        defaultWorldConfig
      );
    });

    it("gives the config the game runs on", async () => {
      const saved = configWith({
        tasks: { ...defaultWorldConfig.tasks, maxTasks: 123 },
      });
      vi.mocked(openSave).mockResolvedValue({
        config: saved,
        ids: { nextEntityId: unsafeEntityId(0), players: new Map() },
      });

      const { received } = await join(await createGame());

      expect(getWorldConfig()).toBe(saved);
      expect(received[0]).toMatchObject({ type: "init", config: saved });
    });
  });

  describe("the world", () => {
    it("is made by a world generator seeded from the config", async () => {
      const generation = { ...defaultWorldConfig.generation, seed: "a seed" };

      await createGame(storage, configWith({ generation }));

      expect(createWorldGenerator).toHaveBeenCalledExactlyOnceWith("a seed");
    });

    it("is streamed with that generator, and what the save has ready", async () => {
      const game = await createGame();

      game.tick(timeStep(0));

      expect(streamToPlayers).toHaveBeenCalledWith(
        expect.anything(),
        flatGenerator,
        expect.anything(),
        expect.any(Set),
        store.isReady
      );
    });
  });

  describe("joining", () => {
    it("is not done by connecting alone", async () => {
      const game = await createGame();
      const { received, send } = connection();

      game.connect(send);

      expect(received).toHaveLength(0);
    });

    it("tells a new player their id, the time and the config", async () => {
      const game = await createGame();
      game.tick({ ...timeStep(0), now: 7 });

      const { received } = await join(game);

      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({
        type: "init",
        time: { now: 7 },
        config: defaultWorldConfig,
      });
    });

    it("tells a player who joins before the first tick the time as it is", async () => {
      const before = Date.now() / 1e3;

      const {
        received: [init],
      } = await join(await createGame());

      expect(init?.type === "init" && init.time.now).toBeGreaterThanOrEqual(
        before
      );
    });

    it("remembers a new player, and adds them to the world", async () => {
      const game = await createGame();
      const playerId = newPlayerId();

      const { id } = await join(game, playerId);
      game.tick(timeStep(0));

      expect(store.players.get(playerId)).toMatchObject({ id });
      const { players, world } = stateOf();
      expect(players.has(id)).toBe(true);
      expect(world.entities.optGet(id, "position")).toBeDefined();
    });

    it("has the player look and be called as they now choose", async () => {
      const game = await createGame();
      const playerId = newPlayerId();
      const first = await join(game, playerId);
      first.session.disconnect();
      const { appearance } = testCharacter;
      const chosen: Character = {
        name: "Ada",
        appearance: {
          ...appearance,
          colours: { ...appearance.colours, hair: "#ffffff" },
        },
      };
      const { received, send } = connection();

      connectTo(game, send).receive(joinOf(playerId, chosen));
      await vi.waitFor(() => {
        expect(received).not.toHaveLength(0);
      });
      game.tick(timeStep(0));

      const { world } = stateOf();
      const id = playerIdOf(received);
      expect(world.entities.optGet(id, "name")).toBe(chosen.name);
      expect(world.entities.optGet(id, "appearance")).toEqual(
        chosen.appearance
      );
    });

    it("loads the bundles around the player before letting them in", async () => {
      const loading = Promise.withResolvers<undefined>();
      store.load.mockReturnValue(loading.promise);
      const game = await createGame();
      const { received, send } = connection();

      connectTo(game, send).receive(joinOf(newPlayerId()));
      await Promise.resolve();

      expect(store.load).toHaveBeenCalledOnce();
      expect(received).toHaveLength(0);

      loading.resolve(undefined);
      await vi.waitFor(() => {
        expect(received).toHaveLength(1);
      });
    });

    it("gives each player a different id", async () => {
      const game = await createGame();

      const first = await join(game);
      const second = await join(game);

      expect(first.id).not.toBe(second.id);
    });

    it("lets a player be connected only once at a time", async () => {
      const game = await createGame();
      const playerId = newPlayerId();
      await join(game, playerId);
      const { received, send } = connection();
      const session = connectTo(game, send);

      session.receive(joinOf(playerId));

      expect(received).toEqual([
        { type: "error", error: { type: "alreadyConnected" } },
      ]);
    });

    it("ignores a connection which has already joined", async () => {
      const game = await createGame();
      const { received, session } = await join(game);

      session.receive(joinOf(newPlayerId()));

      expect(received).toHaveLength(1);
      expect(store.load).toHaveBeenCalledOnce();
    });

    it("keeps refusing a second connection after a refused one leaves", async () => {
      const game = await createGame();
      const playerId = newPlayerId();
      await join(game, playerId);
      const refused = connectTo(game);
      refused.receive(joinOf(playerId));
      refused.disconnect();
      const { received, send } = connection();

      connectTo(game, send).receive(joinOf(playerId));

      expect(received).toMatchObject([{ type: "error" }]);
    });

    it("lets a player who left come back as the same entity", async () => {
      const game = await createGame();
      const playerId = newPlayerId();
      const first = await join(game, playerId);
      first.session.disconnect();

      const second = await join(game, playerId);
      game.tick(timeStep(0));

      expect(second.id).toBe(first.id);
      expect(store.offline.size).toBe(0);
      expect(
        stateOf().world.entities.optGet(second.id, "position")
      ).toBeDefined();
    });

    it("makes a new entity for a player whose own is not saved", async () => {
      const playerId = newPlayerId();
      const gone = unsafeEntityId(99);
      store.players.set(playerId, { id: gone, pos: [1, 1] });

      const { id } = await join(await createGame(), playerId);

      expect(id).not.toBe(gone);
      expect(store.players.get(playerId)).toMatchObject({ id, pos: [1, 1] });
    });

    it("forgets a player who leaves while their bundles load", async () => {
      const loading = Promise.withResolvers<undefined>();
      store.load.mockReturnValueOnce(loading.promise);
      const game = await createGame();
      const playerId = newPlayerId();
      const { received, send } = connection();
      const session = connectTo(game, send);
      session.receive(joinOf(playerId));

      session.disconnect();
      loading.resolve(undefined);
      await join(game, playerId);

      expect(received).toHaveLength(0);
    });

    it("logs a failure to load", async () => {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const error = new Error("Unreadable");
      store.load.mockRejectedValue(error);
      const game = await createGame();

      connectTo(game).receive(joinOf(newPlayerId()));

      await vi.waitFor(() => {
        expect(log).toHaveBeenCalledWith(error);
      });
      log.mockRestore();
    });
  });

  describe("connect", () => {
    it("turns away connections beyond the limit, until one leaves", async () => {
      const game = await createGame();
      const first = connectTo(game);
      for (let i = 1; i < MAX_PLAYERS; i++) connectTo(game);

      expect(game.connect(connection().send)).toBeUndefined();

      // Leaving twice only makes room once.
      first.disconnect();
      first.disconnect();

      expect(game.connect(connection().send)).toBeDefined();
      expect(game.connect(connection().send)).toBeUndefined();
    });
  });

  describe("onlinePlayers", () => {
    it("names everyone who is in the world", async () => {
      const game = await createGame();
      const first = await join(game);
      const second = await join(game);
      connectTo(game);

      expect(game.onlinePlayers()).toEqual([
        { id: first.id, character: testCharacter },
        { id: second.id, character: testCharacter },
      ]);
    });

    it("is sent to everyone as people come and go", async () => {
      const game = await createGame();
      const watcher = connection();
      connectTo(game, watcher.send).receive(joinOf(newPlayerId()));
      await vi.waitFor(() => {
        expect(watcher.lists).toHaveLength(1);
      });

      const { session, id } = await join(game);
      session.disconnect();

      const own = playerIdOf(watcher.received);
      expect(watcher.lists.map(list => list.map(player => player.id))).toEqual([
        [own],
        [own, id],
        [own],
      ]);
    });

    it("leaves out whoever has left", async () => {
      const game = await createGame();
      const { session } = await join(game);

      session.disconnect();

      expect(game.onlinePlayers()).toEqual([]);
    });
  });

  describe("configure", () => {
    const spawnPos: Pos = [40, 50];
    const update: WorldConfig = configWith({
      world: { ...defaultWorldConfig.world, spawnPos },
    });

    it("runs the game on the change, and saves it", async () => {
      const game = await createGame(storage, defaultWorldConfig);

      await game.configure(update);

      expect(getWorldConfig().world.spawnPos).toStrictEqual(spawnPos);
      expect(saveConfig).toHaveBeenCalledExactlyOnceWith(
        storage,
        getWorldConfig()
      );
    });

    it("tells everyone who is here, and whoever joins later", async () => {
      const game = await createGame();
      const early = await join(game);

      await game.configure(update);
      const late = await join(game);

      expect(early.received.at(-1)).toMatchObject({
        type: "worldConfigUpdate",
        update: { world: { spawnPos } },
      });
      expect(late.received[0]).toMatchObject({
        type: "init",
        config: { world: { spawnPos } },
      });
    });

    it("draws the picture again, around where players now start", async () => {
      vi.mocked(drawThumbnail).mockReturnValue(new Uint8Array());
      const game = await createGame(storage, defaultWorldConfig, () => "");
      await game.save();
      vi.mocked(drawThumbnail).mockClear();

      await game.configure(update);
      await game.save();

      expect(drawThumbnail).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        regionsAround(
          worldToRegionPos(spawnPos),
          defaultWorldConfig.world.loadedSideLength
        ),
        expect.anything()
      );
    });
  });

  describe("kick", () => {
    const joinWith = async (game: Game, drop?: () => void) => {
      const { received, send } = connection();
      const session = game.connect(send, drop) ?? raise(new Error("No room"));
      session.receive(joinOf(newPlayerId()));
      await vi.waitFor(() => {
        expect(received).not.toHaveLength(0);
      });
      return { received, session, id: playerIdOf(received) };
    };

    it("tells the player why, then drops them", async () => {
      const game = await createGame();
      const drop = vi.fn();
      const { id, received } = await joinWith(game, drop);

      game.kick(id);

      expect(received.at(-1)).toEqual({
        type: "error",
        error: { type: "kicked" },
      });
      expect(drop).toHaveBeenCalledOnce();
    });

    it("leaves alone whoever can't be dropped, or has left", async () => {
      const game = await createGame();
      const drop = vi.fn();
      const host = await joinWith(game);
      const gone = await joinWith(game, drop);
      gone.session.disconnect();

      game.kick(host.id);
      game.kick(gone.id);

      expect(host.received).toHaveLength(1);
      expect(drop).not.toHaveBeenCalled();
    });
  });

  describe("receive", () => {
    const message: ClientMessage = { type: "move", position: [3, 4] };

    it("takes a message it can handle", async () => {
      const { session } = await join(await createGame());

      expect(session.receive(messageOf(message))).toBe(true);
    });

    it("refuses a message which is too big", async () => {
      const { session } = await join(await createGame());

      const tooBig = new Uint8Array(MAX_MESSAGE_BYTES + 1);

      expect(session.receive(tooBig)).toBe(false);
      expect(messageHandler).not.toHaveBeenCalled();
    });

    it("refuses and logs a message whose handling fails", async () => {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const error = new Error("Broken");
      vi.mocked(messageHandler).mockImplementationOnce(() => {
        throw error;
      });
      const { session } = await join(await createGame());

      expect(session.receive(messageOf(message))).toBe(false);
      expect(log).toHaveBeenCalledWith(error);
      log.mockRestore();
    });

    it("hears nothing from whoever has left", async () => {
      const { session } = await join(await createGame());
      session.disconnect();

      expect(session.receive(messageOf(message))).toBe(true);
      expect(messageHandler).not.toHaveBeenCalled();
    });

    it("passes what it decodes to the message handler, for the player", async () => {
      const game = await createGame();
      const { session, id } = await join(game);
      game.tick(timeStep(0));

      session.receive(messageOf(message));

      expect(messageHandler).toHaveBeenCalledExactlyOnceWith(
        stateOf(),
        id,
        message
      );
    });

    it("ignores messages it cannot decode", async () => {
      const { session } = await join(await createGame());

      session.receive(Uint8Array.of(9, 9, 9));

      expect(messageHandler).not.toHaveBeenCalled();
    });

    it("ignores messages from whoever has not joined", async () => {
      const game = await createGame();

      connectTo(game).receive(messageOf(message));

      expect(messageHandler).not.toHaveBeenCalled();
    });
  });

  describe("disconnect", () => {
    it("takes the player out of the world, holding their entity", async () => {
      const game = await createGame();
      const leaver = await join(game);
      const stayer = await join(game);

      leaver.session.disconnect();
      game.tick(timeStep(0));

      const { players, world } = stateOf();
      expect([...players.keys()]).toEqual([stayer.id]);
      expect(world.entities.optGet(leaver.id, "position")).toBeUndefined();
      expect(store.offline.has(leaver.id)).toBe(true);
    });

    it("does nothing for whoever never joined", async () => {
      const game = await createGame();

      connectTo(game).disconnect();

      expect(store.offline.size).toBe(0);
    });
  });

  describe("between players", () => {
    it("sends what is streamed to a player down their connection alone", async () => {
      const game = await createGame();
      const first = await join(game);
      const second = await join(game);
      game.tick(timeStep(0));
      const message: ServerMessage = {
        type: "regions",
        snapshot: new Map(),
        removed: new Set([first.id]),
      };

      stateOf().players.get(first.id)?.send(message);

      expect(first.received.slice(1)).toEqual([message]);
      expect(second.received).toHaveLength(1);
    });
  });

  describe("tick", () => {
    it("sets the time, and runs each system on the state in order", async () => {
      const game = await createGame();
      const time = { ...timeStep(1), now: 3 };

      game.tick(time);

      const state = stateOf();
      expect(state.time).toBe(time);
      const [first, second] = serverSystems.map(system => vi.mocked(system));
      expect(first?.mock.calls).toEqual([[state]]);
      expect(second?.mock.calls).toEqual([[state]]);
      expect(first?.mock.invocationCallOrder[0]).toBeLessThan(
        second?.mock.invocationCallOrder[0] ?? 0
      );
    });

    it("simulates only around the players", async () => {
      const game = await createGame();
      await join(game);
      const away = defaultWorldConfig.world.regionSideLength * 100;

      game.tick(timeStep(0));

      const { world } = stateOf();
      expect(world.isSimulated([0, 0])).toBe(true);
      expect(world.isSimulated([away, 0])).toBe(false);
    });

    it("streams the entities which changed in the tick, once", async () => {
      const game = await createGame();
      const { id } = await join(game);
      const [system] = serverSystems;
      vi.mocked(
        system ?? raise(new Error("No systems"))
      ).mockImplementationOnce(state => {
        state.world.entities.add(id, "position", [1, 1]);
      });

      game.tick(timeStep(0));
      game.tick(timeStep(0));

      const [first, second] = vi
        .mocked(streamToPlayers)
        .mock.calls.map(([, , changes]) => changes.entities);
      expect(first?.has(id)).toBe(true);
      expect(second?.has(id)).toBe(false);
    });

    it("streams and marks the structures and terrain which changed", async () => {
      const game = await createGame();
      const changedAt = [30, 40] as const;
      const [region, subTile] = worldPosToRegionIds([...changedAt]);
      const [system] = serverSystems;
      await join(game);
      vi.mocked(
        system ?? raise(new Error("No systems"))
      ).mockImplementationOnce(state => {
        state.world.structures.addStructureAt([...changedAt], { type: "tree" });
        state.world.terrain.addTile([...changedAt], tileToId(tiles[1]));
      });
      game.tick(timeStep(0));
      vi.mocked(streamToPlayers).mockClear();
      store.mark.mockClear();
      vi.mocked(
        system ?? raise(new Error("No systems"))
      ).mockImplementationOnce(state => {
        state.world.structures.addStructureAt([...changedAt], { type: "tree" });
        state.world.terrain.addTile([...changedAt], tileToId(tiles[0]));
      });

      game.tick(timeStep(0));

      const [, , changes, terrain] =
        vi.mocked(streamToPlayers).mock.lastCall ??
        raise(new Error("Nothing was streamed"));
      expect([...(changes.structures.get(region)?.set.keys() ?? [])]).toEqual([
        subTile,
      ]);
      expect(terrain).toEqual(new Set([region]));
      expect([...(store.mark.mock.lastCall?.[0].regions ?? [])]).toContain(
        region
      );
    });
  });

  describe("saving", () => {
    const interval = 5;
    const config = configWith({
      save: { ...defaultWorldConfig.save, interval },
    });

    it("happens once each interval has passed", async () => {
      const game = await createGame(storage, config);
      const start = Date.now() / 1e3;

      game.tick({ ...timeStep(0), now: start });
      expect(store.save).not.toHaveBeenCalled();

      game.tick({ ...timeStep(0), now: start + interval + 1 });
      game.tick({ ...timeStep(0), now: start + interval + 2 });
      expect(store.save).toHaveBeenCalledOnce();
    });

    it("logs a failure to save", async () => {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const error = new Error("Disk full");
      store.save.mockRejectedValue(error);
      const game = await createGame(storage, config);

      game.tick({ ...timeStep(0), now: Date.now() / 1e3 + 2 * interval });

      await vi.waitFor(() => {
        expect(log).toHaveBeenCalledWith(error);
      });
      log.mockRestore();
    });

    it("keeps the regions of everyone connected or joining", async () => {
      const game = await createGame();
      const { id } = await join(game);
      const held: RegionId = regionPosToId(unsafeRegionPos([500, 500]));
      game.tick(timeStep(0));
      stateOf().players.get(id)?.loadedRegions.add(held);
      const playerId = newPlayerId();
      const away = regionPosToId(unsafeRegionPos([-100, -100]));
      store.players.set(playerId, {
        id: unsafeEntityId(50),
        pos: [-1600, -1600],
      });
      store.load.mockReturnValue(Promise.withResolvers<undefined>().promise);
      connectTo(game).receive(joinOf(playerId));

      await game.save();

      const [inUse] = store.save.mock.lastCall ?? raise(new Error("No save"));
      expect(inUse()).toContain(held);
      expect(inUse()).toContain(away);
      expect(inUse()).toContain(regionPosToId(unsafeRegionPos([0, 0])));
    });
  });

  describe("the picture", () => {
    const image = Uint8Array.of(1);
    const colours = () => undefined;

    const pictureStorage = (existing?: Uint8Array<ArrayBuffer>) => ({
      read: vi.fn<SaveStorage["read"]>(() => Promise.resolve(existing)),
      write: vi.fn<SaveStorage["write"]>(() => Promise.resolve()),
    });

    const configOnSave = (thumbnailOnSave: boolean) =>
      configWith({ save: { ...defaultWorldConfig.save, thumbnailOnSave } });

    // Changes the ground where players start, in the tick this runs.
    const changeGround = (game: Game) => {
      const [system] = serverSystems;
      vi.mocked(
        system ?? raise(new Error("No systems"))
      ).mockImplementationOnce(state => {
        state.world.terrain.addTile(
          [...getWorldConfig().world.spawnPos],
          tileToId(tiles[1])
        );
      });
      game.tick(timeStep(0));
    };

    beforeEach(() => {
      vi.mocked(drawThumbnail).mockReturnValue(image);
    });

    it("is made of the loaded regions around the spawn, once there are any", async () => {
      const saves = pictureStorage();
      const game = await createGame(saves, defaultWorldConfig, colours);

      await join(game);
      await join(game);

      const { spawnPos, loadedSideLength } = defaultWorldConfig.world;
      expect(drawThumbnail).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        regionsAround(worldToRegionPos(spawnPos), loadedSideLength),
        colours
      );
      expect(saves.write).toHaveBeenCalledExactlyOnceWith(
        new Map([[THUMBNAIL_PATH, image]])
      );
    });

    it("is not made without colours to draw it in", async () => {
      await join(await createGame(pictureStorage()));

      expect(drawThumbnail).not.toHaveBeenCalled();
    });

    it("is left alone as a world with one is opened", async () => {
      const saves = pictureStorage(image);
      const game = await createGame(saves, defaultWorldConfig, colours);

      await join(game);
      await game.save();

      expect(drawThumbnail).not.toHaveBeenCalled();
    });

    it("is drawn again on a save after the ground there changes", async () => {
      const game = await createGame(
        pictureStorage(image),
        configOnSave(true),
        colours
      );
      await join(game);

      changeGround(game);
      await game.save();
      await game.save();

      expect(drawThumbnail).toHaveBeenCalledOnce();
    });

    it.each<[string, (world: World) => unknown, number]>([
      [
        "something painted appears",
        world => world.entities.spawn({ type: "pile", position: [0, 0] }),
        1,
      ],
      [
        "something else appears",
        world => world.entities.spawn({ type: "item", position: [0, 0] }),
        0,
      ],
      [
        "an entity goes",
        world => {
          const [player] = world.entities.query("type");
          world.entities.despawn(player ?? raise(new Error("No entity")));
        },
        1,
      ],
    ])("redraws on a save after %s, or not", async (_name, change, draws) => {
      // Only piles are painted, as far as this goes.
      vi.mocked(isPaintedType).mockImplementation(
        (type): type is "pile" => type === "pile"
      );
      const game = await createGame(
        pictureStorage(image),
        configOnSave(true),
        colours
      );
      await join(game);
      game.tick(timeStep(0));
      await game.save();
      vi.mocked(drawThumbnail).mockClear();

      const [system] = serverSystems;
      vi.mocked(
        system ?? raise(new Error("No systems"))
      ).mockImplementationOnce(state => {
        change(state.world);
      });
      game.tick(timeStep(0));
      await game.save();

      expect(drawThumbnail).toHaveBeenCalledTimes(draws);
    });

    it("is not drawn again on a save if the config says so", async () => {
      const game = await createGame(
        pictureStorage(image),
        configOnSave(false),
        colours
      );
      await join(game);

      changeGround(game);
      await game.save();

      expect(drawThumbnail).not.toHaveBeenCalled();
    });

    it("waits for every region before writing one", async () => {
      vi.mocked(drawThumbnail).mockReturnValue(undefined);
      const saves = pictureStorage();
      const game = await createGame(saves, defaultWorldConfig, colours);

      await game.save();

      expect(saves.write).not.toHaveBeenCalled();
    });

    it("is tried again after failing to be written", async () => {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const error = new Error("Disk full");
      const saves = pictureStorage();
      saves.write.mockRejectedValueOnce(error);
      const game = await createGame(saves, defaultWorldConfig, colours);

      await game.save();
      await game.save();

      expect(log).toHaveBeenCalledWith(error);
      expect(saves.write).toHaveBeenCalledTimes(2);
      log.mockRestore();
    });
  });
});
