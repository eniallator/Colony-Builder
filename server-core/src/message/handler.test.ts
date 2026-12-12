import {
  createPile,
  createPlayer,
  defaultDataConfig,
  regionPosToId,
  unsafeEntityId,
  World,
  type EntityId,
  type RegionId,
  type Time,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { Vector } from "vectyped";
import { describe, expect, it, vi } from "vitest";

import type { State } from "../state.ts";
import { messageHandler } from "./handler.ts";

const origin = regionPosToId(0, 0);
const east = regionPosToId(1, 0);
const north = regionPosToId(0, -1);

const stateWith = (
  world: World,
  ...players: [EntityId, RegionId[]][]
): State => ({
  world,
  time: { start: 0, lastFrame: 0, now: 0, delta: 0 } satisfies Time,
  players: new Map(
    players.map(([id, regions]) => [
      id,
      {
        send: vi.fn(),
        loadedRegions: new Set(regions),
        loadedEntities: new Set(),
      },
    ])
  ),
  lastPositions: new Map(),
});

describe("messageHandler", () => {
  describe("move", () => {
    it("sets the destination of the player", () => {
      const world = new World();
      const player = createPlayer(world);

      messageHandler(stateWith(world, [player, []]), player, {
        type: "move",
        position: Vector.create(3, 4),
      });

      expect(world.entities.get(player, "destination").toArray()).toEqual([
        3, 4,
      ]);
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = createPlayer(world);
      const other = createPlayer(world);

      messageHandler(stateWith(world, [player, []], [other, []]), player, {
        type: "move",
        position: Vector.create(3, 4),
      });

      expect(world.entities.optGet(other, "destination")).toBeUndefined();
    });
  });

  describe("unload", () => {
    const loadedOf = (state: State, id: EntityId) => [
      ...(state.players.get(id)?.loadedRegions ?? []),
    ];

    it("forgets the unloaded regions of the player", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWith(world, [player, [origin, east, north]]);

      messageHandler(state, player, { type: "unload", ids: [origin, north] });

      expect(loadedOf(state, player)).toEqual([east]);
    });

    it("ignores ids the player has not loaded", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWith(world, [player, [origin]]);

      messageHandler(state, player, { type: "unload", ids: [east] });

      expect(loadedOf(state, player)).toEqual([origin]);
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = createPlayer(world);
      const other = createPlayer(world);
      const state = stateWith(
        world,
        [player, [origin, east]],
        [other, [origin, east]]
      );

      messageHandler(state, player, { type: "unload", ids: [origin] });

      expect(loadedOf(state, player)).toEqual([east]);
      expect(loadedOf(state, other)).toEqual([origin, east]);
    });

    it("throws for a player that is not connected", () => {
      const world = new World();
      const player = createPlayer(world);

      expect(() => {
        messageHandler(stateWith(world), player, {
          type: "unload",
          ids: [origin],
        });
      }).toThrow(`Player ${player} not found`);
    });
  });

  describe("unloadEntities", () => {
    const first = unsafeEntityId(1);
    const second = unsafeEntityId(2);
    const third = unsafeEntityId(3);

    // A connected player that the server has already sent `entities` to.
    const stateWithLoaded = (
      world: World,
      ...players: [EntityId, EntityId[]][]
    ): State => {
      const state = stateWith(world);
      for (const [id, entities] of players) {
        state.players.set(id, {
          send: vi.fn(),
          loadedRegions: new Set(),
          loadedEntities: new Set(entities),
        });
      }
      return state;
    };

    const loadedEntitiesOf = (state: State, id: EntityId) => [
      ...(state.players.get(id)?.loadedEntities ?? []),
    ];

    it("forgets the unloaded entities of the player", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWithLoaded(world, [player, [first, second, third]]);

      messageHandler(state, player, {
        type: "unloadEntities",
        ids: [first, third],
      });

      expect(loadedEntitiesOf(state, player)).toEqual([second]);
    });

    it("ignores ids the player has not loaded", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWithLoaded(world, [player, [first]]);

      messageHandler(state, player, { type: "unloadEntities", ids: [second] });

      expect(loadedEntitiesOf(state, player)).toEqual([first]);
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = createPlayer(world);
      const other = createPlayer(world);
      const state = stateWithLoaded(
        world,
        [player, [first, second]],
        [other, [first, second]]
      );

      messageHandler(state, player, { type: "unloadEntities", ids: [first] });

      expect(loadedEntitiesOf(state, player)).toEqual([second]);
      expect(loadedEntitiesOf(state, other)).toEqual([first, second]);
    });

    it("throws for a player that is not connected", () => {
      const world = new World();
      const player = createPlayer(world);

      expect(() => {
        messageHandler(stateWith(world), player, {
          type: "unloadEntities",
          ids: [first],
        });
      }).toThrow(`Player ${player} not found`);
    });
  });

  describe("taskAction", () => {
    it("does the action to the task list, for the player sending it", () => {
      const world = new World();
      const player = createPlayer(world);

      messageHandler(stateWith(world, [player, []]), player, {
        type: "taskAction",
        id: player,
        action: {
          type: "add",
          tasks: [{ type: "dropInventory", target: Vector.create(1, 0) }],
        },
      });

      expect(world.entities.get(player, "taskList").tasks.size).toBe(1);
    });
  });

  describe("processAction", () => {
    it("does the action to the process of the processor", () => {
      const world = new World();
      const player = createPlayer(world);
      const pile = createPile(world, Vector.zero(2));
      const recipe = findRecipeId(
        id =>
          defaultDataConfig.processing.processors
            .get("pile")
            ?.recipes.has(id) === true
      );

      messageHandler(stateWith(world, [player, []]), player, {
        type: "processAction",
        processor: pile,
        action: { type: "choose", recipe },
      });

      expect(world.entities.get(pile, "process")).toEqual({
        type: "queued",
        recipe,
      });
    });
  });

  it("throws on a message it does not know", () => {
    const world = new World();
    const player = createPlayer(world);

    expect(() => {
      // @ts-expect-error the message type is not part of the protocol
      messageHandler(stateWith(world), player, { type: "unknown" });
    }).toThrow("Value not exhausted");
  });
});
