import {
  defaultDataConfig,
  encClientMessage,
  encServerMessage,
  getDataConfig,
  regionPosToId,
  unsafeRegionPos,
  worldPosToRegionIds,
  type ClientMessage,
  type DataConfig,
  type EntityId,
  type RegionId,
  type ServerMessage,
} from "@colony-builder/shared";
import { flatGenerator, timeStep } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createGame, type ConnectionSend } from "./game.ts";
import { messageHandler, streamToPlayers } from "./network/index.ts";
import type { State } from "./state.ts";
import { serverSystems } from "./system/index.ts";
import { createWorldGenerator } from "./terrain/worldGenerator.ts";

// What streaming, the systems and the terrain do is not under test here.
vi.mock("./network/index.ts", () => ({
  messageHandler: vi.fn(),
  streamToPlayers: vi.fn(),
}));
vi.mock("./system/index.ts", () => ({ serverSystems: [vi.fn(), vi.fn()] }));
vi.mock("./terrain/worldGenerator.ts", () => ({
  createWorldGenerator: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(messageHandler).mockReset();
  vi.mocked(streamToPlayers).mockReset();
  vi.mocked(createWorldGenerator).mockReset().mockReturnValue(flatGenerator);
  for (const system of serverSystems) vi.mocked(system).mockReset();
});

// A connection which decodes whatever it is sent.
const connection = () => {
  const received: ServerMessage[] = [];
  const send: ConnectionSend = bytes => {
    received.push(
      encServerMessage.decode(bytes) ??
        raise(new Error("Could not decode a message"))
    );
  };
  return { received, send };
};

const playerIdOf = (received: ServerMessage[]) => {
  const [init] = received;
  return init?.type === "init" ? init.id : raise(new Error("No init"));
};

// The state which the game passes to streaming, as of the last tick.
const stateOf = (): State =>
  vi.mocked(streamToPlayers).mock.lastCall?.[0] ??
  raise(new Error("Nothing was streamed"));

describe("createGame", () => {
  describe("the world", () => {
    it("is made by the world generator by default", () => {
      createGame();

      expect(createWorldGenerator).toHaveBeenCalledOnce();
    });

    it("is loaded around the origin by the generator it is given", () => {
      const game = createGame(flatGenerator);
      game.tick(timeStep(0));

      expect(createWorldGenerator).not.toHaveBeenCalled();
      expect(stateOf().world.terrain.optTileAt([0, 0])).toBeDefined();
    });

    it("is streamed to the players with the same generator, as it is given", () => {
      const game = createGame(flatGenerator);

      game.tick(timeStep(0));

      expect(streamToPlayers).toHaveBeenCalledWith(
        expect.anything(),
        flatGenerator,
        expect.any(Set)
      );
    });
  });

  describe("connect", () => {
    it("tells a new player their id, the time and the config", () => {
      const config: DataConfig = {
        ...defaultDataConfig,
        player: { speed: defaultDataConfig.player.speed + 1 },
      };
      const { received, send } = connection();

      createGame(flatGenerator, config).connect(send);

      expect(received).toHaveLength(1);
      expect(received[0]).toMatchObject({ type: "init", config });
    });

    it("runs on the config it is given", () => {
      const config: DataConfig = {
        ...defaultDataConfig,
        player: { speed: defaultDataConfig.player.speed + 1 },
      };

      createGame(flatGenerator, config);

      expect(getDataConfig()).toBe(config);
    });

    it("tells a player who connects before the first tick the time as it is", () => {
      const before = Date.now() / 1000;
      const { received, send } = connection();

      createGame(flatGenerator).connect(send);

      const [init] = received;
      expect(init?.type === "init" && init.time.now).toBeGreaterThanOrEqual(
        before
      );
    });

    it("tells a player who connects later how far the game has got", () => {
      const game = createGame(flatGenerator);
      const time = { ...timeStep(0), now: 7 };
      game.tick(time);
      const { received, send } = connection();

      game.connect(send);

      const [init] = received;
      expect(init?.type === "init" && init.time.now).toBe(7);
    });

    it("gives each player a different id", () => {
      const game = createGame(flatGenerator);
      const [first, second] = [connection(), connection()];

      game.connect(first.send);
      game.connect(second.send);

      expect(playerIdOf(first.received)).not.toBe(playerIdOf(second.received));
    });

    it("adds the player to the world, to be streamed to", () => {
      const game = createGame(flatGenerator);
      const { received, send } = connection();
      game.connect(send);

      game.tick(timeStep(0));

      const state = stateOf();
      const id = playerIdOf(received);
      expect(state.players.has(id)).toBe(true);
      expect(state.world.entities.optGet(id, "position")).toBeDefined();
    });
  });

  describe("receive", () => {
    const connected = () => {
      const game = createGame(flatGenerator);
      const { received, send } = connection();
      const session = game.connect(send);
      game.tick(timeStep(0));
      return { session, id: playerIdOf(received), state: stateOf() };
    };

    it("passes what it decodes to the message handler, for the player", () => {
      const { session, id, state } = connected();
      const message: ClientMessage = { type: "move", position: [3, 4] };

      session.receive(encClientMessage.encode(message));

      expect(messageHandler).toHaveBeenCalledExactlyOnceWith(
        state,
        id,
        message
      );
    });

    it("ignores messages it cannot decode", () => {
      const { session } = connected();

      session.receive(Uint8Array.of(9, 9, 9));

      expect(messageHandler).not.toHaveBeenCalled();
    });
  });

  describe("disconnect", () => {
    it("removes the player, and their entity", () => {
      const game = createGame(flatGenerator);
      const { received, send } = connection();
      const session = game.connect(send);
      const id = playerIdOf(received);

      session.disconnect();
      game.tick(timeStep(0));

      const state = stateOf();
      expect(state.players.has(id)).toBe(false);
      expect(state.world.entities.optGet(id, "position")).toBeUndefined();
    });

    it("leaves the other players", () => {
      const game = createGame(flatGenerator);
      const [leaver, stayer] = [connection(), connection()];
      const session = game.connect(leaver.send);
      game.connect(stayer.send);

      session.disconnect();
      game.tick(timeStep(0));

      const { players } = stateOf();
      expect(players.has(playerIdOf(stayer.received))).toBe(true);
      expect(players.has(playerIdOf(leaver.received))).toBe(false);
    });
  });

  describe("between players", () => {
    // Two players in one game, each with a connection of their own.
    const pair = () => {
      const game = createGame(flatGenerator);
      const join = () => {
        const { received, send } = connection();
        const session = game.connect(send);
        return { received, session, id: playerIdOf(received) };
      };
      const players = [join(), join()] as const;
      game.tick(timeStep(0));
      return { game, join, players, state: stateOf() };
    };

    it("sends a new player's welcome to them alone", () => {
      const {
        players: [first, second],
      } = pair();

      expect(first.received).toHaveLength(1);
      expect(second.received).toHaveLength(1);
    });

    it("sends what is streamed to a player down their connection alone", () => {
      const {
        players: [first, second],
        state,
      } = pair();
      const message: ServerMessage = {
        type: "entities",
        snapshot: new Map(),
        despawned: new Set([first.id]),
      };

      state.players.get(first.id)?.send(message);

      expect(first.received.slice(1)).toEqual([message]);
      expect(second.received).toHaveLength(1);
    });

    it("handles each message as the player whose session received it", () => {
      const {
        players: [first, second],
        state,
      } = pair();
      const messages = [3, 4, 5].map((x): ClientMessage => ({
        type: "move",
        position: [x, x],
      }));
      const [a, b, c] = messages;
      const receive = (
        { session }: typeof first,
        message: ClientMessage | undefined
      ) => {
        session.receive(
          encClientMessage.encode(message ?? raise(new Error("No message")))
        );
      };

      receive(second, a);
      receive(first, b);
      receive(second, c);

      expect(vi.mocked(messageHandler).mock.calls).toEqual([
        [state, second.id, a],
        [state, first.id, b],
        [state, second.id, c],
      ]);
    });

    it("sends each message in bytes which no other message shares", () => {
      const game = createGame(flatGenerator);
      const sent: Uint8Array[] = [];
      game.connect(bytes => sent.push(bytes));
      const [welcome] = sent;
      const asSent = welcome?.slice();

      game.connect(bytes => sent.push(bytes));

      expect(sent).toHaveLength(2);
      expect(new Set(sent.map(({ buffer }) => buffer)).size).toBe(2);
      expect(welcome).toEqual(asSent);
    });

    it("does not hand a new player the id of one who has gone or stayed", () => {
      const {
        join,
        players: [leaver, stayer],
      } = pair();

      leaver.session.disconnect();
      const joiner = join();

      expect([leaver.id, stayer.id]).not.toContain(joiner.id);
    });
  });

  describe("tick", () => {
    it("sets the time, and runs each system on the state in order", () => {
      const game = createGame(flatGenerator);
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

    it("streams the entities which changed in the tick, once", () => {
      const game = createGame(flatGenerator);
      const { received, send } = connection();
      game.connect(send);
      const id = playerIdOf(received);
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
        .mock.calls.map(([, , dirty]) => dirty);
      expect(first?.has(id)).toBe(true);
      expect(second?.has(id)).toBe(false);
    });

    describe("changed regions", () => {
      const changedAt = [30, 40] as const;
      const [changedRegion] = worldPosToRegionIds([...changedAt]);
      const untouched = regionPosToId(unsafeRegionPos([5, 5]));

      // A player who has been sent both regions, as of the first tick.
      const sent = () => {
        const game = createGame(flatGenerator);
        const { send } = connection();
        game.connect(send);
        const loaded = new Map<EntityId, Set<RegionId>>();
        vi.mocked(streamToPlayers).mockImplementation(({ players }) => {
          for (const [id, player] of players) {
            if (!loaded.has(id)) {
              player.loadedRegions = new Set([changedRegion, untouched]);
              player.cameraRegion = untouched;
            }
            loaded.set(id, new Set(player.loadedRegions));
          }
        });
        game.tick(timeStep(0));
        return { game, loaded };
      };

      it("forgets a region which changed, and has the regions gone through again", () => {
        const { game } = sent();
        const [system] = serverSystems;
        vi.mocked(
          system ?? raise(new Error("No systems"))
        ).mockImplementationOnce(state => {
          state.world.structures.addStructureAt([...changedAt], {
            type: "tree",
          });
        });
        let seen: { loaded: Set<RegionId>; camera?: RegionId } | undefined;
        vi.mocked(streamToPlayers).mockImplementationOnce(({ players }) => {
          const [player] = players.values();
          seen = {
            loaded: new Set(player?.loadedRegions),
            camera: player?.cameraRegion,
          };
        });

        game.tick(timeStep(0));

        expect(seen?.loaded).toEqual(new Set([untouched]));
        expect(seen?.camera).toBeUndefined();
      });

      it("keeps the regions, and the camera, when none changed", () => {
        const { game } = sent();
        let seen: { loaded: Set<RegionId>; camera?: RegionId } | undefined;
        vi.mocked(streamToPlayers).mockImplementationOnce(({ players }) => {
          const [player] = players.values();
          seen = {
            loaded: new Set(player?.loadedRegions),
            camera: player?.cameraRegion,
          };
        });

        game.tick(timeStep(0));

        expect(seen?.loaded).toEqual(new Set([changedRegion, untouched]));
        expect(seen?.camera).toBe(untouched);
      });
    });
  });
});
