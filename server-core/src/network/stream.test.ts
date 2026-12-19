import {
  defaultDataConfig,
  regionPosToId,
  setDataConfig,
  subTilePosToId,
  unsafeEntityId,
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
  ...defaultDataConfig,
  world: { ...defaultDataConfig.world, loadedSideLength: 4 },
};
const { loadedSideLength, regionSideLength } = config.world;
const half = loadedSideLength / 2;

beforeAll(() => {
  setDataConfig(config);
});

const origin: Pos = [0, 0];
// Well outside what a player at the origin has loaded.
const faraway: Pos = [regionSideLength * (half + 2), 0];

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
    state.players.set(id, {
      send,
      loadedRegions: new Set<RegionId>(),
      loadedEntities: new Set<EntityId>(),
    });
    const playerState =
      state.players.get(id) ?? raise(new Error("The player is not connected"));
    const of = <T extends ServerMessage["type"]>(type: T) =>
      send.mock.calls
        .map(([message]) => message)
        .filter(
          (message): message is Extract<ServerMessage, { type: T }> =>
            message.type === type
        );
    const messageTypes = () => send.mock.calls.map(([{ type }]) => type);
    return { id, playerState, of, messageTypes };
  };

  const stream = (dirty: EntityId[] = []) => {
    world.indexEntities();
    streamToPlayers(state, flatGenerator, new Set(dirty));
  };

  return { world, connect, stream };
};

describe("streamToPlayers", () => {
  describe("regions", () => {
    it("sends the regions around a new player on the first go", () => {
      const { connect, stream } = setup();
      const player = connect();

      stream();

      const [load] = player.of("load");
      const has = (x: number, y: number) =>
        load?.snapshot.has(regionPosToId(unsafeRegionPos([x, y])));
      expect(load?.snapshot.size).toBe(loadedSideLength ** 2);
      expect(has(-half, -half)).toBe(true);
      expect(has(half - 1, half - 1)).toBe(true);
      expect(has(half, 0)).toBe(false);
    });

    it("sends the regions before the entities", () => {
      const { connect, stream } = setup();
      const player = connect();

      stream();

      expect(player.messageTypes()).toEqual(["load", "entities"]);
    });

    it("does not resend regions the player already has", () => {
      const { connect, stream } = setup();
      const player = connect();

      stream();
      stream();

      expect(player.of("load")).toHaveLength(1);
    });

    it("sends each player their own regions", () => {
      const { connect, stream } = setup();
      const early = connect();
      stream();
      const late = connect();
      stream();

      expect(early.of("load")).toHaveLength(1);
      expect(late.of("load")).toHaveLength(1);
      expect(late.of("load")[0]?.snapshot.size).toBe(loadedSideLength ** 2);
    });

    it("sends only the newly in-range regions when the player crosses into a new region", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      stream();

      world.entities.add(player.id, "position", [regionSideLength, 0]);
      stream();

      const [first, second] = player.of("load");
      const before = new Set(first?.snapshot.keys());
      expect(second?.snapshot.size).toBe(loadedSideLength);
      for (const id of second?.snapshot.keys() ?? []) {
        expect(before.has(id)).toBe(false);
      }
    });

    it("does not go through the regions again while the camera stays in one", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      stream();

      world.entities.add(player.id, "position", [1, 1]);
      stream();

      expect(player.of("load")).toHaveLength(1);
    });

    it("sends nothing when the camera is reset and the player has every region", () => {
      const { connect, stream } = setup();
      const player = connect();
      stream();
      player.playerState.cameraRegion = undefined;

      stream();

      expect(player.of("load")).toHaveLength(1);
    });

    it("sends again a region the player no longer has, once the camera is reset", () => {
      const { connect, stream } = setup();
      const player = connect();
      stream();
      const [dropped] = player.playerState.loadedRegions;
      if (dropped != null) player.playerState.loadedRegions.delete(dropped);
      player.playerState.cameraRegion = undefined;

      stream();

      const [, second] = player.of("load");
      expect([...(second?.snapshot.keys() ?? [])]).toEqual([dropped]);
    });

    it("sends the regions which structures reaching into its regions are in", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const outsidePos = unsafeRegionPos([half + 3, half + 3]);
      const outside = regionPosToId(outsidePos);
      world.loadWorld(
        vector.multiply(outsidePos, regionSideLength),
        flatGenerator
      );
      vi.spyOn(world.lookup, "reaching").mockReturnValue([
        {
          domain: "structure",
          regionId: outside,
          subTileId: subTilePosToId(unsafeSubTilePos([0, 0])),
        },
        { domain: "entity", id: world.entities.spawn({ position: origin }) },
      ]);

      stream();

      expect(player.of("load")[0]?.snapshot.has(outside)).toBe(true);
    });
  });

  describe("between players", () => {
    it("sends the regions one player moves into to that player alone", () => {
      const { world, connect, stream } = setup();
      const [mover, stayer] = [connect(), connect()];
      stream();

      world.entities.add(mover.id, "position", [regionSideLength, 0]);
      stream([mover.id]);

      expect(mover.of("load")).toHaveLength(2);
      expect(stayer.of("load")).toHaveLength(1);
    });

    it("sends again only what the player who dropped it no longer has", () => {
      const { connect, stream } = setup();
      const [dropper, other] = [connect(), connect()];
      stream();

      dropper.playerState.loadedRegions.clear();
      dropper.playerState.cameraRegion = undefined;
      dropper.playerState.loadedEntities.clear();
      stream();

      expect(dropper.messageTypes()).toEqual([
        "load",
        "entities",
        "load",
        "entities",
      ]);
      expect(other.messageTypes()).toEqual(["load", "entities"]);
    });

    it("sends each player's inventory under their own id", () => {
      const { world, connect, stream } = setup();
      const players = [connect(), connect()];
      const inventories = players.map(({ id }, idx) => {
        const inventory = { items: {}, readonly: idx === 0 };
        world.entities.add(id, "inventory", inventory);
        return [id, inventory] as const;
      });

      stream();

      for (const player of players) {
        const [sent] = player.of("entities");
        for (const [id, inventory] of inventories) {
          expect(sent?.snapshot.get(id)?.inventory).toBe(inventory);
        }
      }
    });
  });

  describe("entities", () => {
    it("sends the entities near a player on the first go, themselves included", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const near = world.entities.spawn({ position: [1, 1] });

      stream();

      const [sent] = player.of("entities");
      expect(new Set(sent?.snapshot.keys())).toEqual(
        new Set([player.id, near])
      );
    });

    it("only sends the entities near the player", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const far = world.entities.spawn({ position: faraway });

      stream();

      expect(player.of("entities")[0]?.snapshot.has(far)).toBe(false);
    });

    it("sends nothing again while nothing changes", () => {
      const { connect, stream } = setup();
      const player = connect();

      stream();
      stream();

      expect(player.of("entities")).toHaveLength(1);
    });

    it("sends only the entities which changed", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const other = world.entities.spawn({ position: [1, 1] });
      stream();

      stream([other]);

      const [, second] = player.of("entities");
      expect([...(second?.snapshot.keys() ?? [])]).toEqual([other]);
    });

    it("sends a change to every player who has the entity", () => {
      const { world, connect, stream } = setup();
      const [first, second] = [connect(), connect()];
      const other = world.entities.spawn({ position: [1, 1] });
      stream();

      stream([other]);

      expect(first.of("entities")).toHaveLength(2);
      expect(second.of("entities")).toHaveLength(2);
    });

    it("sends again an entity the player no longer has", () => {
      const { connect, stream } = setup();
      const [player, other] = [connect(), connect()];
      stream();

      player.playerState.loadedEntities.delete(other.id);
      stream();

      const [, second] = player.of("entities");
      expect([...(second?.snapshot.keys() ?? [])]).toEqual([other.id]);
      expect(other.of("entities")).toHaveLength(1);
    });

    it("sends the entities which reach into the player's regions", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const reaching = world.entities.spawn({ position: faraway });
      vi.spyOn(world.lookup, "reaching").mockReturnValue([
        {
          domain: "structure",
          regionId: regionPosToId(unsafeRegionPos([0, 0])),
          subTileId: subTilePosToId(unsafeSubTilePos([0, 0])),
        },
        { domain: "entity", id: reaching },
      ]);

      stream();

      expect(player.of("entities")[0]?.snapshot.has(reaching)).toBe(true);
    });

    it("tells the player of an entity it had which has gone", () => {
      const { world, connect, stream } = setup();
      const player = connect();
      const other = world.entities.spawn({ position: [1, 1] });
      stream();

      world.entities.despawn(other);
      stream([other]);

      const [, second] = player.of("entities");
      expect([...(second?.despawned ?? [])]).toEqual([other]);
    });

    it("does not tell the player of the despawn of an entity it never had", () => {
      const { connect, stream } = setup();
      const player = connect();
      stream();

      stream([unsafeEntityId(9.9999e4)]);

      expect(player.of("entities")).toHaveLength(1);
    });
  });
});
