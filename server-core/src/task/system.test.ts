import {
  cleanTask,
  World,
  type EntityId,
  type Gather,
  type Pos,
  type Task,
  type TaskList,
} from "@colony-builder/shared";
import { taskListOf, timeStep } from "@colony-builder/shared/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { taskSystem } from "./system.ts";
import { isTargetLoaded, noteTarget } from "./targets.ts";
import type { TaskRunner } from "./types.ts";

const { dropInventoryRun, dropInventoryValidate, gatherRun, gatherValidate } =
  vi.hoisted(() => ({
    dropInventoryRun: vi.fn<TaskRunner["run"]>(),
    dropInventoryValidate: vi.fn<TaskRunner["validate"]>(),
    gatherRun: vi.fn<TaskRunner["run"]>(),
    gatherValidate: vi.fn<TaskRunner["validate"]>(),
  }));

// What the tasks do is not under test here, only how they are run and listed.
vi.mock("./runners/index.ts", () => ({
  taskRunnerRegistry: {
    dropInventory: {
      run: dropInventoryRun,
      validate: dropInventoryValidate,
    },
    gather: {
      run: gatherRun,
      validate: gatherValidate,
    },
  },
}));

vi.mock("./targets.ts", () => ({
  isTargetLoaded: vi.fn(),
  noteTarget: vi.fn(),
}));

const position: Pos = [5, 5];

beforeEach(() => {
  vi.mocked(isTargetLoaded).mockReset().mockReturnValue(true);
  vi.mocked(noteTarget).mockReset();
  for (const run of [dropInventoryRun, gatherRun]) {
    run.mockReset().mockReturnValue({ done: true });
  }
  for (const validate of [dropInventoryValidate, gatherValidate]) {
    validate.mockReset().mockReturnValue(true);
  }
});

const time = timeStep(1);

const runSystem = (world: World) => {
  taskSystem({ world, time, players: new Map(), lastPositions: new Map() });
};

// A drop which is queued again for its target, and one which isn't.
const dropOnTile: Task = { type: "dropInventory", target: position };
const dropOnSpot: Task = { type: "dropInventory" };

// An entity with a task list, which repeats unless it is given a `mode`.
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

    expect(dropInventoryRun).toHaveBeenCalledExactlyOnceWith({
      entity: { id, position, inventory: world.entities.get(id, "inventory") },
      task: dropOnTile,
      world,
      time,
    });
  });

  it("waits on a task whose target isn't loaded, having noted it", () => {
    vi.mocked(isTargetLoaded).mockReturnValue(false);
    const world = new World();
    const id = listed(world, [dropOnTile]);

    runSystem(world);

    expect(noteTarget).toHaveBeenCalledExactlyOnceWith(world, dropOnTile);
    expect(dropInventoryRun).not.toHaveBeenCalled();
    expect(tasksOf(world, id)).toEqual([dropOnTile]);
  });

  it("leaves alone an entity which isn't simulated", () => {
    const world = new World();
    listed(world, [dropOnTile]);
    world.simulateAround([], 1);

    runSystem(world);

    expect(dropInventoryRun).not.toHaveBeenCalled();
  });

  it("runs the task of each entity", () => {
    const world = new World();
    listed(world, [dropOnTile]);
    listed(world, [dropOnTile]);

    runSystem(world);

    expect(dropInventoryRun).toHaveBeenCalledTimes(2);
  });

  it("works on none of the tasks of a resting list", () => {
    const world = new World();
    listed(world, [dropOnTile], "rest");

    runSystem(world);

    expect(dropInventoryRun).not.toHaveBeenCalled();
  });

  it("does nothing for an empty task list", () => {
    const world = new World();
    listed(world, []);

    runSystem(world);

    expect(dropInventoryRun).not.toHaveBeenCalled();
  });

  it("ignores entities without a task list", () => {
    const world = new World();
    world.entities.spawn({ position });

    runSystem(world);

    expect(dropInventoryRun).not.toHaveBeenCalled();
  });

  it("skips an entity which is gone by the time it is reached", () => {
    const world = new World();
    const first = listed(world, [dropOnTile]);
    const second = listed(world, [dropOnTile]);
    vi.mocked(dropInventoryRun).mockImplementationOnce(() => {
      world.entities.despawn(second);
      world.entities.despawn(first);
      return { done: true };
    });

    runSystem(world);

    expect(dropInventoryRun).toHaveBeenCalledOnce();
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
      vi.mocked(dropInventoryRun).mockReturnValue({ done: false });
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
      dropInventoryValidate.mockReturnValue(false);
      const world = new World();
      const id = listed(world, [dropOnSpot]);

      runSystem(world);

      expect(tasksOf(world, id)).toEqual([]);
    });

    it("asks whether a finished task can be queued again", () => {
      const world = new World();
      const id = listed(world, [dropOnTile]);

      runSystem(world);

      expect(dropInventoryValidate).toHaveBeenCalledExactlyOnceWith({
        world,
        id,
        task: dropOnTile,
        repeat: true,
      });
    });

    it("queues a finished task again without the state of its last go", () => {
      const world = new World();
      const target = world.entities.spawn({ position });
      const task: Gather = {
        type: "gather",
        target: { domain: "entity", id: target },
        endsAt: 5,
      };
      const id = listed(world, [task]);

      runSystem(world);

      expect(tasksOf(world, id)).toEqual([cleanTask(task)]);
    });

    it("finishes a task of an entity which holds nothing", () => {
      dropInventoryValidate.mockReturnValue(false);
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

      expect(dropInventoryRun).toHaveBeenCalledOnce();
    });
  });

  describe("changed entities", () => {
    const flushed = (world: World) => [
      ...world.entities.flushDirtyEntities().keys(),
    ];

    it("marks the entity dirty when its task changes", () => {
      vi.mocked(dropInventoryRun).mockReturnValue({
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
      vi.mocked(dropInventoryRun).mockReturnValue({ done: false });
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
