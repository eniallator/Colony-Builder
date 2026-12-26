import {
  defaultWorldConfig,
  regionPosToId,
  setWorldConfig,
  subTilePosToId,
  tiles,
  tileToId,
  unsafeRegionPos,
  unsafeSubTilePos,
  World,
  type EntityId,
  type Pos,
  type RegionId,
  type ServerMessage,
} from "@colony-builder/shared";
import { flatGenerator, timeStep } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { State } from "../state.ts";
import { streamToPlayers } from "./stream.ts";

// A small loaded square, since streaming costs grow with its area.
const config = {
  ...defaultWorldConfig,
  world: { ...defaultWorldConfig.world, loadedSideLength: 4 },
};
const { loadedSideLength, regionSideLength } = config.world;
const half = loadedSideLength / 2;

beforeAll(() => {
  setWorldConfig(config);
});

const origin: Pos = [0, 0];
const home = regionPosToId(unsafeRegionPos([0, 0]));
// Well outside what a player at the origin has loaded.
const farRegionPos = unsafeRegionPos([half + 3, 0]);
const farRegion = regionPosToId(farRegionPos);
const faraway: Pos = vector.multiply(farRegionPos, regionSideLength);

// A world with a way to connect players to it and stream to them.
const setup = () => {
  const world = new World({ trackChanges: true });
  const state: State = {
    world,
    time: timeStep(0),
    players: new Map(),
    lastPositions: new Map(),
  };

  const connect = (at: Pos = origin) => {
    const id = world.entities.spawn({ position: at });
    const send = vi.fn<(message: ServerMessage) => void>();
    state.players.set(id, { send, loadedRegions: new Set<RegionId>() });
    const playerState =
      state.players.get(id) ?? raise(new Error("The player is not connected"));
    const sent = () =>
      send.mock.calls
        .map(([message]) => message)
        .filter(message => message.type === "regions");
    return { id, playerState, sent };
  };

  const stream = (isReady: (region: RegionId) => boolean = () => true) => {
    const previous = world.indexEntities();
    streamToPlayers(
      state,
      flatGenerator,
      {
        previous,
        structures: world.structures.flushDirtyStructures(),
        entities: world.entities.flushDirtyEntities(),
      },
      new Set(world.terrain.flushDirtyRegions()),
      isReady
    );
  };

  return { world, connect, stream };
};

// Every entity in a message, whichever region it is under.
const entitiesOf = (
  message: Extract<ServerMessage, { type: "regions" }> | undefined
): EntityId[] =>
  [...(message?.snapshot.values() ?? [])].flatMap(layers => [
    ...(layers.entities?.keys() ?? []),
  ]);

describe("streamToPlayers", () => {
  describe("regions", () => {
    it("sends the regions around a new player on the first go", () => {
      const { connect, stream } = setup();
      const player = connect();

      stream();

      const [first] = player.sent();
      const has = (x: number, y: number) =>
        first?.snapshot.has(regionPosToId(unsafeRegionPos([x, y])));
      expect(first?.snapshot.size).toBe(loadedSideLength ** 2);
      expect(has(-half, -half)).toBe(true);
      expect(has(half - 1, half - 1)).toBe(true);
      expect(has(half, 0)).toBe(false);
    });

    it("neither generates nor sends a region until it is ready", () => {
      const { world, connect, stream } = setup();
      const player = connect();

      stream(region => region !== home);
      expect(world.terrain.optGet(home)).toBeUndefined();
      expect(player.sent()[0]?.snapshot.has(home)).toBe(false);

      stream();
      expect([...(player.sent()[1]?.snapshot.keys() ?? [])]).toEqual([home]);
    });

    it("sends nothing again while nothing changes", () => {
      const { connect, stream } = setup();
      const player = connect();

      stream();
      stream();

      expect(player.sent()).toHaveLength(1);
      expect(player.playerState.loadedRegions.size).toBe(loadedSideLength ** 2);
    });

    it("sends only the newly in-range regions when the player crosses into a new region", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      stream();

      world.entities.add(player.id, "position", [regionSideLength, 0]);
      stream();

      const [first, second] = player.sent();
      const whole = [...(second?.snapshot ?? [])].filter(
        ([, layers]) => layers.tiles != null
      );
      expect(whole).toHaveLength(loadedSideLength);
      for (const [id] of whole) expect(first?.snapshot.has(id)).toBe(false);
    });

    it("sends again a region the player no longer has", () => {
      const { connect, stream } = setup();
      const player = connect();
      stream();

      player.playerState.loadedRegions.delete(home);
      stream();

      const [, second] = player.sent();
      expect([...(second?.snapshot.keys() ?? [])]).toEqual([home]);
    });

    it("sends again a held region whose terrain changed", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      stream();

      world.terrain.addTile(origin, tileToId(tiles[1]));
      stream();

      const [, second] = player.sent();
      expect([...(second?.snapshot.keys() ?? [])]).toEqual([home]);
      expect(second?.snapshot.get(home)?.tiles).toBeDefined();
    });

    it("sends the regions which structures reaching into its regions are in", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      vi.spyOn(world.lookup, "reaching").mockReturnValue([
        {
          domain: "structure",
          regionId: farRegion,
          subTileId: subTilePosToId(unsafeSubTilePos([0, 0])),
        },
      ]);

      stream();

      expect(player.sent()[0]?.snapshot.has(farRegion)).toBe(true);
    });

    it("generates and sends the region of an entity reaching into its regions", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const reaching = world.entities.spawn({ position: faraway });
      vi.spyOn(world.lookup, "reaching").mockReturnValue([
        { domain: "entity", id: reaching },
      ]);

      stream();

      const layers = player.sent()[0]?.snapshot.get(farRegion);
      expect(layers?.tiles).toBeDefined();
      expect(layers?.entities?.has(reaching)).toBe(true);
    });
  });

  describe("changes", () => {
    const watching = () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const other = world.entities.spawn({ position: [1, 1] });
      stream();
      return { world, player, other, connect, stream };
    };

    it("sends only what changed of an entity the player has", () => {
      const { world, player, other, stream } = watching();

      world.entities.add(other, "position", [2, 2]);
      stream();

      const [, second] = player.sent();
      expect(entitiesOf(second)).toEqual([other]);
      expect(second?.snapshot.get(home)?.tiles).toBeUndefined();
      expect(second?.snapshot.get(home)?.entities?.get(other)?.type).toBe(
        "update"
      );
    });

    it("tells the player of an entity it had which has gone", () => {
      const { world, player, other, stream } = watching();

      world.entities.despawn(other);
      stream();

      const [, second] = player.sent();
      expect([...(second?.removed ?? [])]).toEqual([other]);
    });

    it("sends each player their own regions", () => {
      const { player, connect, stream } = watching();
      const late = connect();

      stream();

      expect(late.sent()[0]?.snapshot.size).toBe(loadedSideLength ** 2);
      // The first player only hears of the one who joined.
      const [, second] = player.sent();
      expect(entitiesOf(second)).toEqual([late.id]);
    });
  });
});
