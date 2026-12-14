import {
  canWork,
  cleanTask,
  getDataConfig,
  isWorkable,
  placeableAt,
  tiles,
  unsafeEntityId,
  World,
  worldPosToRegionIds,
  type EntityId,
  type GatherEntity,
  type GatherStructure,
  type GatherTile,
  type Pos,
  type StructureType,
  type Task,
  type TaskList,
  type Tile,
  type TransferInventory,
  type WorkProcess,
} from "@colony-builder/shared";
import { taskListOf, timeStep } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  dropInventoryTask,
  gatherEntityTask,
  workProcessTask,
} from "./runners/index.ts";
import { isValidTask, taskSystem } from "./system.ts";

// What the tasks do is not under test here, only how they are run and listed.
vi.mock("./runners/index.ts", () => ({
  dropInventoryTask: vi.fn(),
  gatherEntityTask: vi.fn(),
  gatherStructureTask: vi.fn(),
  gatherTileTask: vi.fn(),
  placeItemTask: vi.fn(),
  transferInventoryTask: vi.fn(),
  workProcessTask: vi.fn(),
}));
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  canWork: vi.fn(),
  isWorkable: vi.fn(),
  placeableAt: vi.fn(),
}));

const { drops, placing } = getDataConfig();
const position: Pos = [5, 5];

const [droppingTile = raise(new Error("No tile drops anything"))] =
  drops.tiles.keys();
const [droppingEntity = raise(new Error("No entity drops anything"))] =
  drops.entities.keys();
const droppingStructure =
  [...drops.structures.keys()].find(
    (type): type is Exclude<StructureType, "conveyor"> => type !== "conveyor"
  ) ?? raise(new Error("No structure drops anything"));
const [placedItem = raise(new Error("Nothing can be placed"))] =
  placing.placeables.keys();
const [placeable = raise(new Error("Nothing can be placed"))] =
  placing.placeables.values();

beforeEach(() => {
  vi.mocked(dropInventoryTask).mockReset().mockReturnValue({ done: true });
  vi.mocked(gatherEntityTask).mockReset().mockReturnValue({ done: true });
  vi.mocked(workProcessTask).mockReset().mockReturnValue({ done: true });
  vi.mocked(canWork).mockReset().mockReturnValue(true);
  vi.mocked(isWorkable).mockReset().mockReturnValue(true);
  vi.mocked(placeableAt).mockReset().mockReturnValue(null);
});

const time = timeStep(1);

const runSystem = (world: World) => {
  taskSystem({ world, time, players: new Map(), lastPositions: new Map() });
};

// A drop which is queued again for its target, and one which isn't.
const dropOnTile: Task = { type: "dropInventory", target: position };
const dropOnSpot: Task = { type: "dropInventory" };

/** An entity with a task list, which repeats unless it is given a `mode`. */
const listed = (
  world: World,
  tasks: Task[],
  mode?: TaskList["mode"]
): EntityId =>
  world.entities.spawn({
    position,
    inventory: { items: {} },
    taskList: taskListOf(tasks, mode),
  });

const tasksOf = (world: World, id: EntityId) => [
  ...world.entities.get(id, "taskList").tasks.values(),
];

describe("taskSystem", () => {
  it("runs the entity's first task, with the entity, the task, the world and the time", () => {
    const world = new World();
    const id = listed(world, [dropOnTile, dropOnSpot]);

    runSystem(world);

    expect(dropInventoryTask).toHaveBeenCalledExactlyOnceWith({
      entity: { id, position, inventory: world.entities.get(id, "inventory") },
      task: dropOnTile,
      world,
      time,
    });
  });

  it("runs the task of each entity", () => {
    const world = new World();
    listed(world, [dropOnTile]);
    listed(world, [dropOnTile]);

    runSystem(world);

    expect(dropInventoryTask).toHaveBeenCalledTimes(2);
  });

  it("works on none of the tasks of a resting list", () => {
    const world = new World();
    listed(world, [dropOnTile], "rest");

    runSystem(world);

    expect(dropInventoryTask).not.toHaveBeenCalled();
  });

  it("does nothing for an empty task list", () => {
    const world = new World();
    listed(world, []);

    runSystem(world);

    expect(dropInventoryTask).not.toHaveBeenCalled();
  });

  it("ignores entities without a task list", () => {
    const world = new World();
    world.entities.spawn({ position });

    runSystem(world);

    expect(dropInventoryTask).not.toHaveBeenCalled();
  });

  it("skips an entity which is gone by the time it is reached", () => {
    const world = new World();
    const first = listed(world, [dropOnTile]);
    const second = listed(world, [dropOnTile]);
    vi.mocked(dropInventoryTask).mockImplementationOnce(() => {
      world.entities.despawn(second);
      world.entities.despawn(first);
      return { done: true };
    });

    runSystem(world);

    expect(dropInventoryTask).toHaveBeenCalledOnce();
  });

  it("throws on a task it does not know", () => {
    const world = new World();
    // as-never-needed: it has to be outside `Task`, so no typed value fits.
    listed(world, [{ type: "unknown" } as never]);

    expect(() => {
      runSystem(world);
    }).toThrow(TypeError);
  });

  describe("task list", () => {
    it("keeps a task at the front until it is finished", () => {
      vi.mocked(dropInventoryTask).mockReturnValue({ done: false });
      const world = new World();
      const id = listed(world, [dropOnTile, dropOnSpot]);

      runSystem(world);

      expect(tasksOf(world, id)).toEqual([dropOnTile, dropOnSpot]);
    });

    it("moves a finished task to the back when repeating, under its own id", () => {
      const world = new World();
      const id = listed(world, [dropOnTile, dropOnSpot]);
      const { tasks } = world.entities.get(id, "taskList");
      const [first, second] = tasks.keys();

      runSystem(world);

      expect([...tasks.keys()]).toEqual([second, first]);
      expect(tasksOf(world, id)).toEqual([dropOnSpot, dropOnTile]);
    });

    it("discards a finished task when not repeating", () => {
      const world = new World();
      const id = listed(world, [dropOnTile, dropOnSpot], "once");

      runSystem(world);

      expect(tasksOf(world, id)).toEqual([dropOnSpot]);
    });

    it("discards a finished task which can't be queued again", () => {
      const world = new World();
      const id = listed(world, [dropOnSpot]);

      runSystem(world);

      expect(tasksOf(world, id)).toEqual([]);
    });

    it("queues a finished task again without the state of its last go", () => {
      const world = new World();
      const target = world.entities.spawn({
        position,
        type: droppingEntity,
      });
      const task: GatherEntity = {
        type: "gatherEntity",
        id: target,
        endsAt: 5,
      };
      const id = listed(world, [task]);

      runSystem(world);

      expect(tasksOf(world, id)).toEqual([cleanTask(task)]);
    });

    it("finishes a task of an entity which holds nothing", () => {
      const world = new World();
      const id = world.entities.spawn({
        position,
        taskList: taskListOf([dropOnSpot]),
      });

      runSystem(world);

      expect(tasksOf(world, id)).toEqual([]);
      expect(world.entities.optGet(id, "inventory")).toBeUndefined();
    });

    it("runs only the first task in a tick", () => {
      const world = new World();
      listed(world, [dropOnTile, dropOnSpot], "once");

      runSystem(world);

      expect(dropInventoryTask).toHaveBeenCalledOnce();
    });
  });

  describe("changed entities", () => {
    const flushed = (world: World) => world.entities.flushDirtyEntities();

    it("marks the entity dirty when its task changes", () => {
      vi.mocked(dropInventoryTask).mockReturnValue({
        done: false,
        changed: true,
      });
      const world = new World();
      const id = listed(world, [dropOnTile]);
      flushed(world);

      runSystem(world);

      expect(flushed(world)).toEqual([id]);
    });

    it("leaves the entity clean while its task is unchanged", () => {
      vi.mocked(dropInventoryTask).mockReturnValue({ done: false });
      const world = new World();
      listed(world, [dropOnTile]);
      flushed(world);

      runSystem(world);

      expect(flushed(world)).toEqual([]);
    });

    it("marks the entity dirty when its task finishes", () => {
      const world = new World();
      const id = listed(world, [dropOnTile]);
      flushed(world);

      runSystem(world);

      expect(flushed(world)).toEqual([id]);
    });

    it("leaves an entity with no tasks clean", () => {
      const world = new World();
      listed(world, []);
      flushed(world);

      runSystem(world);

      expect(flushed(world)).toEqual([]);
    });
  });
});

describe("isValidTask", () => {
  // An id no entity in these worlds is given.
  const nobody = unsafeEntityId(1000);

  describe("gatherTile", () => {
    const task: GatherTile = {
      type: "gatherTile",
      target: position,
      endsAt: undefined,
    };
    const withTile = (tile: Tile | undefined) => {
      const world = new World();
      vi.spyOn(world.terrain, "optTileAt").mockReturnValue(tile);
      return world;
    };

    it("is allowed for a tile that drops something", () => {
      expect(isValidTask(withTile(droppingTile), nobody, task)).toBe(true);
    });

    it("is refused for a tile that drops nothing", () => {
      const barren =
        tiles.find(tile => !drops.tiles.has(tile)) ??
        raise(new Error("Every tile drops something"));

      expect(isValidTask(withTile(barren), nobody, task)).toBe(false);
    });

    it("is refused for terrain which isn't loaded", () => {
      expect(isValidTask(withTile(undefined), nobody, task)).toBe(false);
    });
  });

  describe("gatherEntity", () => {
    const gathering = (id: EntityId): GatherEntity => ({
      type: "gatherEntity",
      id,
      endsAt: undefined,
    });

    it("is allowed for an entity of a type that drops something", () => {
      const world = new World();
      const target = world.entities.spawn({ position, type: droppingEntity });

      expect(isValidTask(world, nobody, gathering(target))).toBe(true);
    });

    it("is refused for a type that drops nothing", () => {
      const world = new World();
      const target = world.entities.spawn({ position, type: droppingEntity });
      vi.spyOn(drops.entities, "has").mockReturnValue(false);

      expect(isValidTask(world, nobody, gathering(target))).toBe(false);
    });

    it("is refused for an entity which has gone", () => {
      expect(isValidTask(new World(), nobody, gathering(nobody))).toBe(false);
    });

    it("is refused for gathering itself", () => {
      const world = new World();
      const id = world.entities.spawn({ position, type: droppingEntity });

      expect(isValidTask(world, id, gathering(id))).toBe(false);
    });
  });

  describe("gatherStructure", () => {
    const [regionId, subTileId] = worldPosToRegionIds(position);
    const task: GatherStructure = {
      type: "gatherStructure",
      regionId,
      subTileId,
      endsAt: undefined,
    };
    const withStructure = () => {
      const world = new World();
      world.structures.addStructureAt(position, { type: droppingStructure });
      return world;
    };

    it("is refused where there is no structure", () => {
      expect(isValidTask(new World(), nobody, task)).toBe(false);
    });

    it("is allowed for a structure that drops something", () => {
      expect(isValidTask(withStructure(), nobody, task)).toBe(true);
    });

    it("is refused for a structure that drops nothing", () => {
      const world = withStructure();
      vi.spyOn(drops.structures, "has").mockReturnValue(false);

      expect(isValidTask(world, nobody, task)).toBe(false);
    });
  });

  describe("dropInventory", () => {
    it("is always allowed to start", () => {
      expect(isValidTask(new World(), nobody, dropOnSpot)).toBe(true);
    });

    it("is only queued again when it has a target to drop on", () => {
      const world = new World();

      expect(isValidTask(world, nobody, dropOnSpot, true)).toBe(false);
      expect(isValidTask(world, nobody, dropOnTile, true)).toBe(true);
    });
  });

  describe("transferInventory", () => {
    const transferTo = (
      targetId: EntityId,
      direction: TransferInventory["direction"] = "give"
    ): TransferInventory => ({
      type: "transferInventory",
      targetId,
      direction,
    });

    const holder = (world: World, type?: "player" | "robot") =>
      world.entities.spawn({
        position,
        inventory: { items: {} },
        ...(type != null && { type }),
      });

    it("is allowed for a target which can hold items", () => {
      const world = new World();

      expect(isValidTask(world, nobody, transferTo(holder(world)))).toBe(true);
    });

    it("is refused for a target which can't hold items", () => {
      const world = new World();
      const target = world.entities.spawn({ position });

      expect(isValidTask(world, nobody, transferTo(target))).toBe(false);
    });

    it("is refused for a target which has gone", () => {
      expect(isValidTask(new World(), nobody, transferTo(nobody))).toBe(false);
    });

    it("is refused with itself", () => {
      const world = new World();
      const id = holder(world);

      expect(isValidTask(world, id, transferTo(id))).toBe(false);
    });

    it("is refused for taking from a player, but not for giving to one", () => {
      const world = new World();
      const player = holder(world, "player");

      expect(isValidTask(world, nobody, transferTo(player, "take"))).toBe(
        false
      );
      expect(isValidTask(world, nobody, transferTo(player, "give"))).toBe(true);
    });

    it("is queued again for a robot, but not for a player", () => {
      const world = new World();
      const task = transferTo(holder(world));

      expect(isValidTask(world, holder(world, "robot"), task, true)).toBe(true);
      expect(isValidTask(world, holder(world, "player"), task, true)).toBe(
        false
      );
    });
  });

  describe("placeItem", () => {
    const placingTask: Task = {
      type: "placeItem",
      itemType: placedItem,
      target: position,
    };

    it("is allowed where the spot allows the item", () => {
      vi.mocked(placeableAt).mockReturnValue(placeable);

      expect(isValidTask(new World(), nobody, placingTask)).toBe(true);
    });

    it("is refused where the spot refuses the item", () => {
      expect(isValidTask(new World(), nobody, placingTask)).toBe(false);
    });

    it("is never queued again, having used up its spot", () => {
      vi.mocked(placeableAt).mockReturnValue(placeable);

      expect(isValidTask(new World(), nobody, placingTask, true)).toBe(false);
    });
  });

  describe("workProcess", () => {
    const working = (action?: WorkProcess["action"]): WorkProcess => ({
      type: "workProcess",
      processor: nobody,
      ...(action != null && { action }),
    });

    it("is allowed for a processor which the entity can work", () => {
      expect(isValidTask(new World(), nobody, working())).toBe(true);
    });

    it("is refused for a processor which can't be worked", () => {
      vi.mocked(isWorkable).mockReturnValue(false);

      expect(isValidTask(new World(), nobody, working())).toBe(false);
    });

    it("is allowed for one which can't be worked until the action is done", () => {
      vi.mocked(isWorkable).mockReturnValue(false);

      expect(
        isValidTask(new World(), nobody, working({ type: "dismantle" }))
      ).toBe(true);
    });

    it("is refused for an entity which can't work it, action or not", () => {
      vi.mocked(canWork).mockReturnValue(false);

      expect(isValidTask(new World(), nobody, working())).toBe(false);
      expect(
        isValidTask(new World(), nobody, working({ type: "dismantle" }))
      ).toBe(false);
    });
  });

  it("throws on a task it does not know", () => {
    // as-never-needed: it has to be outside `Task`, so no typed value fits.
    const unknown = { type: "unknown" } as never;

    expect(() => isValidTask(new World(), nobody, unknown)).toThrow(
      "Value not exhausted"
    );
  });
});
