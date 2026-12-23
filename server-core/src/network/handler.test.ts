import {
  regionPosToId,
  unsafeRegionPos,
  World,
  type EntityId,
  type RegionId,
  type TaskAction,
} from "@colony-builder/shared";
import { taskListOf, timeStep } from "@colony-builder/shared/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { State } from "../state.ts";
import { handleTaskAction } from "../task/index.ts";
import { messageHandler } from "./handler.ts";

// What a task action does is not under test here, only that it is passed on.
vi.mock("../task/index.ts", () => ({ handleTaskAction: vi.fn() }));

const origin = regionPosToId(unsafeRegionPos([0, 0]));
const east = regionPosToId(unsafeRegionPos([1, 0]));
const north = regionPosToId(unsafeRegionPos([0, -1]));

beforeEach(() => {
  vi.mocked(handleTaskAction).mockReset();
});

// A player in the world, with a task list to be cleared.
const spawnPlayer = (world: World) =>
  world.entities.spawn({
    type: "player",
    taskList: taskListOf([{ type: "dropInventory" }]),
  });

const stateWith = (
  world: World,
  ...players: [EntityId, RegionId[]][]
): State => ({
  world,
  time: timeStep(0),
  players: new Map(
    players.map(([id, regions]) => [
      id,
      {
        send: vi.fn(),
        loadedRegions: new Set(regions),
      },
    ])
  ),
  lastPositions: new Map(),
});

describe("messageHandler", () => {
  describe("move", () => {
    it("sets the destination of the player", () => {
      const world = new World();
      const player = spawnPlayer(world);

      messageHandler(stateWith(world, [player, []]), player, {
        type: "move",
        position: [3, 4],
      });

      expect(world.entities.get(player, "destination")).toEqual([3, 4]);
    });

    it("drops the tasks the player had", () => {
      const world = new World();
      const player = spawnPlayer(world);

      messageHandler(stateWith(world, [player, []]), player, {
        type: "move",
        position: [3, 4],
      });

      expect(world.entities.get(player, "taskList").tasks.size).toBe(0);
    });

    it("marks the task list as changed", () => {
      const world = new World();
      const player = spawnPlayer(world);
      const add = vi.spyOn(world.entities, "add");

      messageHandler(stateWith(world, [player, []]), player, {
        type: "move",
        position: [3, 4],
      });

      expect(add).toHaveBeenCalledWith(
        player,
        "taskList",
        world.entities.get(player, "taskList")
      );
    });

    it("leaves a player who has gone gone", () => {
      const world = new World();
      const player = spawnPlayer(world);
      world.entities.despawn(player);

      messageHandler(stateWith(world), player, {
        type: "move",
        position: [3, 4],
      });

      expect(world.entities.optGet(player, "destination")).toBeUndefined();
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = spawnPlayer(world);
      const other = spawnPlayer(world);

      messageHandler(stateWith(world, [player, []], [other, []]), player, {
        type: "move",
        position: [3, 4],
      });

      expect(world.entities.optGet(other, "destination")).toBeUndefined();
      expect(world.entities.get(other, "taskList").tasks.size).toBe(1);
    });
  });

  describe("unload", () => {
    const loadedOf = (state: State, id: EntityId) => [
      ...(state.players.get(id)?.loadedRegions ?? []),
    ];

    it("forgets the unloaded regions of the player", () => {
      const world = new World();
      const player = spawnPlayer(world);
      const state = stateWith(world, [player, [origin, east, north]]);

      messageHandler(state, player, { type: "unload", ids: [origin, north] });

      expect(loadedOf(state, player)).toEqual([east]);
    });

    it("ignores ids the player has not loaded", () => {
      const world = new World();
      const player = spawnPlayer(world);
      const state = stateWith(world, [player, [origin]]);

      messageHandler(state, player, { type: "unload", ids: [east] });

      expect(loadedOf(state, player)).toEqual([origin]);
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = spawnPlayer(world);
      const other = spawnPlayer(world);
      const state = stateWith(
        world,
        [player, [origin, east]],
        [other, [origin, east]]
      );

      messageHandler(state, player, { type: "unload", ids: [origin] });

      expect(loadedOf(state, player)).toEqual([east]);
      expect(loadedOf(state, other)).toEqual([origin, east]);
    });

    it("ignores a player that is not connected", () => {
      const world = new World();
      const player = spawnPlayer(world);

      expect(() => {
        messageHandler(stateWith(world), player, {
          type: "unload",
          ids: [origin],
        });
      }).not.toThrow();
    });
  });

  describe("taskAction", () => {
    it("passes the action on for the player sending it", () => {
      const world = new World();
      const player = spawnPlayer(world);
      const target = spawnPlayer(world);
      const action: TaskAction = { type: "setMode", mode: "rest" };

      messageHandler(stateWith(world, [player, []]), player, {
        type: "taskAction",
        id: target,
        action,
      });

      expect(handleTaskAction).toHaveBeenCalledExactlyOnceWith(
        world,
        player,
        target,
        action
      );
    });
  });

  it("throws on a message it does not know", () => {
    const world = new World();
    const player = spawnPlayer(world);

    expect(() => {
      // @ts-expect-error the message type is not part of the protocol
      messageHandler(stateWith(world), player, { type: "unknown" });
    }).toThrow("Value not exhausted");
  });
});
