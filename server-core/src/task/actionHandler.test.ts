import {
  addTasks,
  TASK_MODES,
  unsafeEntityId,
  unsafeTaskId,
  World,
  type EntityId,
  type Pos,
  type Task,
  type TaskAction,
} from "@colony-builder/shared";
import { taskListOf } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { handleTaskAction } from "./actionHandler.ts";
import { noteTarget } from "./targets.ts";
import type { TaskRunner } from "./types.ts";

const validate = vi.hoisted(() => vi.fn<TaskRunner["validate"]>());

// Which tasks can be carried out is not under test here.
vi.mock("./runners/index.ts", () => ({
  taskRunnerRegistry: {
    dropInventory: { validate },
    gather: { validate },
  },
}));

vi.mock("./targets.ts", () => ({ noteTarget: vi.fn() }));

const drop = (x: number): Task => ({
  type: "dropInventory",
  target: [x, 0],
});
// A task which keeps the time its work ends, to be lost on starting over.
const timed = (endsAt?: number): Task => ({
  type: "gather",
  target: { domain: "entity", id: unsafeEntityId(1) },
  endsAt,
});
// A task which can't be carried out.
const impossible: Task = { type: "dropInventory", target: [99, 99] };

beforeEach(() => {
  validate.mockReset().mockImplementation(({ task }) => task !== impossible);
  vi.mocked(noteTarget).mockReset();
});

describe("adding tasks", () => {
  it("notes the target of each task which is accepted", () => {
    const { world, robot, add } = setup();

    add(robot, drop(1), impossible);

    expect(noteTarget).toHaveBeenCalledExactlyOnceWith(world, drop(1));
  });
});

// A player and a robot, with a way for the player to act on task lists.
const setup = () => {
  const world = new World();
  const player = world.entities.spawn({
    type: "player",
    taskList: taskListOf([], "once"),
  });
  const robot = world.entities.spawn({
    type: "robot",
    taskList: taskListOf(),
  });

  const listOf = (id: EntityId) => world.entities.get(id, "taskList");
  const tasksOf = (id: EntityId) => [...listOf(id).tasks.values()];
  const idsOf = (id: EntityId) => [...listOf(id).tasks.keys()];
  const idAt = (id: EntityId, index: number) =>
    idsOf(id).at(index) ?? raise(new Error("No task"));
  const act = (id: EntityId, action: TaskAction) => {
    handleTaskAction(world, player, id, action);
  };
  const add = (id: EntityId, ...tasks: [Task, ...Task[]]) => {
    act(id, { type: "add", tasks });
  };

  // Gives `id` the tasks as they are, and has it walking somewhere.
  const busy = (id: EntityId, ...tasks: Task[]) => {
    addTasks(listOf(id), tasks);
    const destination: Pos = [1, 1];
    world.entities.add(id, "destination", destination);
    world.entities.flushDirtyEntities();
    return destination;
  };

  return { world, player, robot, tasksOf, idsOf, idAt, listOf, act, add, busy };
};

describe("handleTaskAction", () => {
  describe("add", () => {
    it("replaces the player's tasks", () => {
      const { player, add, tasksOf } = setup();
      add(player, drop(1));

      add(player, drop(2), drop(3));

      expect(tasksOf(player)).toEqual([drop(2), drop(3)]);
    });

    it("adds to the end of a robot's tasks", () => {
      const { player, robot, add, tasksOf } = setup();
      add(robot, drop(1));

      add(robot, drop(2), drop(3));

      expect(tasksOf(robot)).toEqual([drop(1), drop(2), drop(3)]);
      expect(tasksOf(player)).toEqual([]);
    });

    it("gives a replacement task a new id", () => {
      const { player, add, idsOf } = setup();
      add(player, drop(1));
      const [before] = idsOf(player);

      add(player, drop(1));

      expect(idsOf(player)).not.toContain(before);
    });

    it("marks the entity dirty, so the change is sent", () => {
      const { world, robot, add } = setup();
      world.entities.flushDirtyEntities();

      add(robot, drop(1));

      expect([...world.entities.flushDirtyEntities().keys()]).toEqual([robot]);
    });

    it("asks whether each task can be carried out by the entity", () => {
      const { world, robot, add } = setup();

      add(robot, drop(1), drop(2));

      for (const task of [drop(1), drop(2)]) {
        expect(validate).toHaveBeenCalledWith({
          world,
          id: robot,
          task,
          repeat: false,
        });
      }
    });

    it("leaves out the tasks which cannot be carried out", () => {
      const { player, add, tasksOf } = setup();

      add(player, drop(1), impossible, drop(2));

      expect(tasksOf(player)).toEqual([drop(1), drop(2)]);
    });

    it("keeps the player's tasks on an order with nothing which can be carried out", () => {
      const { player, add, busy, world, tasksOf } = setup();
      const destination = busy(player, drop(1));

      add(player, impossible);

      expect(tasksOf(player)).toEqual([drop(1)]);
      expect(world.entities.get(player, "destination")).toBe(destination);
    });

    it("does not take the requested progress on trust", () => {
      const { player, add, tasksOf } = setup();

      add(player, timed(0));

      expect(tasksOf(player)).toEqual([timed()]);
    });

    it("stops the player walking to the task it replaces", () => {
      const { world, player, add, busy } = setup();
      busy(player, drop(1));

      add(player, drop(2));

      expect(world.entities.optGet(player, "destination")).toBeUndefined();
    });

    it("lets an entity with no tasks finish walking where it was going", () => {
      const { world, player, add, busy } = setup();
      const destination = busy(player);

      add(player, drop(1));

      expect(world.entities.get(player, "destination")).toBe(destination);
    });

    it("keeps the player's tasks, putting new ones at the index given", () => {
      const { player, act, busy, tasksOf } = setup();
      busy(player, drop(1), drop(2));

      act(player, { type: "add", tasks: [drop(3)], index: 1 });

      expect(tasksOf(player)).toEqual([drop(1), drop(3), drop(2)]);
    });

    it("starts over a task which another is put in front of", () => {
      const { world, robot, act, busy, tasksOf } = setup();
      busy(robot, timed(5));

      act(robot, { type: "add", tasks: [drop(1)], index: 0 });

      expect(tasksOf(robot)).toEqual([drop(1), timed()]);
      expect(world.entities.optGet(robot, "destination")).toBeUndefined();
    });

    it("leaves a task be for a drop on the spot put in front of it", () => {
      const { world, player, act, busy, tasksOf } = setup();
      const destination = busy(player, timed(5));
      const onTheSpot: Task = { type: "dropInventory" };

      act(player, { type: "add", tasks: [onTheSpot], index: 0 });

      expect(tasksOf(player)).toEqual([onTheSpot, timed(5)]);
      expect(world.entities.get(player, "destination")).toBe(destination);
    });
  });

  describe("remove", () => {
    it("removes the tasks with the given ids", () => {
      const { robot, act, busy, tasksOf, idAt } = setup();
      busy(robot, drop(1), drop(2), drop(3));

      act(robot, {
        type: "remove",
        ids: [idAt(robot, 0), idAt(robot, 2)],
      });

      expect(tasksOf(robot)).toEqual([drop(2)]);
    });

    it("ignores an id which is not in the list", () => {
      const { robot, act, busy, tasksOf } = setup();
      busy(robot, drop(1));

      act(robot, { type: "remove", ids: [unsafeTaskId(99)] });

      expect(tasksOf(robot)).toEqual([drop(1)]);
    });

    it("stops the entity walking to a removed first task", () => {
      const { world, robot, act, busy, idAt } = setup();
      busy(robot, drop(1), drop(2));

      act(robot, { type: "remove", ids: [idAt(robot, 0)] });

      expect(world.entities.optGet(robot, "destination")).toBeUndefined();
    });

    it("keeps the first task going while others are removed", () => {
      const { world, robot, act, busy, tasksOf, idAt } = setup();
      const destination = busy(robot, timed(5), drop(1));

      act(robot, { type: "remove", ids: [idAt(robot, 1)] });

      expect(tasksOf(robot)).toEqual([timed(5)]);
      expect(world.entities.get(robot, "destination")).toBe(destination);
    });
  });

  describe("reorder", () => {
    const moveLast = (index: number) => {
      const context = setup();
      const { robot, act, busy, idsOf } = context;
      busy(robot, drop(1), drop(2), drop(3));
      const taskId = idsOf(robot).at(-1) ?? raise(new Error("No tasks"));

      act(robot, { type: "reorder", taskId, index });

      return { ...context, taskId };
    };

    it("moves the task to the index, keeping its id", () => {
      const { robot, tasksOf, listOf, taskId } = moveLast(1);

      expect(tasksOf(robot)).toEqual([drop(1), drop(3), drop(2)]);
      expect(listOf(robot).tasks.get(taskId)).toEqual(drop(3));
    });

    it("moves a task to the end given an index past it", () => {
      const { robot, act, busy, tasksOf, idAt } = setup();
      busy(robot, drop(1), drop(2));

      act(robot, { type: "reorder", taskId: idAt(robot, 0), index: 99 });

      expect(tasksOf(robot)).toEqual([drop(2), drop(1)]);
    });

    it("ignores an id which is not in the list", () => {
      const { robot, act, busy, tasksOf } = setup();
      busy(robot, drop(1), drop(2));

      act(robot, { type: "reorder", taskId: unsafeTaskId(99), index: 0 });

      expect(tasksOf(robot)).toEqual([drop(1), drop(2)]);
    });

    it("loses the progress and destination of a task moved from first", () => {
      const { world, robot, act, busy, tasksOf, idAt } = setup();
      busy(robot, timed(5), drop(1));

      act(robot, { type: "reorder", taskId: idAt(robot, 0), index: 1 });

      expect(tasksOf(robot)).toEqual([drop(1), timed()]);
      expect(world.entities.optGet(robot, "destination")).toBeUndefined();
    });
  });

  describe("setMode", () => {
    it.each(TASK_MODES)("sets the mode to %s, and sends it", mode => {
      const { world, robot, act, listOf } = setup();
      world.entities.flushDirtyEntities();

      act(robot, { type: "setMode", mode });

      expect(listOf(robot).mode).toBe(mode);
      expect([...world.entities.flushDirtyEntities().keys()]).toEqual([robot]);
    });

    it("sets it on the player's own list", () => {
      const { player, act, listOf } = setup();

      act(player, { type: "setMode", mode: "loop" });

      expect(listOf(player).mode).toBe("loop");
    });

    it.each(["once", "loop"] as const)(
      "keeps the tasks, and the first one going, on %s",
      mode => {
        const { world, robot, act, busy, tasksOf } = setup();
        const destination = busy(robot, timed(5), drop(1));

        act(robot, { type: "setMode", mode });

        expect(tasksOf(robot)).toEqual([timed(5), drop(1)]);
        expect(world.entities.get(robot, "destination")).toBe(destination);
      }
    );

    it("loses the progress and destination of the first task on rest", () => {
      const { world, robot, act, busy, tasksOf } = setup();
      busy(robot, timed(5), drop(1));

      act(robot, { type: "setMode", mode: "rest" });

      expect(tasksOf(robot)).toEqual([timed(), drop(1)]);
      expect(world.entities.optGet(robot, "destination")).toBeUndefined();
    });

    it("leaves a list already resting as it is", () => {
      const { world, robot, act, busy } = setup();
      act(robot, { type: "setMode", mode: "rest" });
      const destination = busy(robot, drop(1));

      act(robot, { type: "setMode", mode: "rest" });

      expect(world.entities.get(robot, "destination")).toBe(destination);
    });
  });

  it.each([
    ["add", { type: "add", tasks: [drop(2)] }],
    ["remove", { type: "remove", ids: [unsafeTaskId(0)] }],
    ["reorder", { type: "reorder", taskId: unsafeTaskId(1), index: 0 }],
    ["setMode", { type: "setMode", mode: "rest" }],
  ] as const)(
    "does not let %s touch another player's tasks",
    (_name, action) => {
      const { world, act, busy, listOf } = setup();
      const other = world.entities.spawn({
        type: "player",
        taskList: taskListOf([], "once"),
      });
      busy(other, drop(0), drop(1));
      const { mode } = listOf(other);
      const tasks = [...listOf(other).tasks];

      act(other, action as TaskAction);

      expect([...listOf(other).tasks]).toEqual(tasks);
      expect(listOf(other).mode).toBe(mode);
      expect(world.entities.flushDirtyEntities().size).toBe(0);
    }
  );

  it("ignores an entity with no task list", () => {
    const { world, add } = setup();
    const id = world.entities.spawn({ type: "robot" });
    world.entities.flushDirtyEntities();

    add(id, drop(1));

    expect(world.entities.optGet(id, "taskList")).toBeUndefined();
    expect(world.entities.flushDirtyEntities().size).toBe(0);
  });

  it("throws for an action it doesn't know", () => {
    const { robot, act } = setup();

    expect(() => {
      // as-never-needed: it has to be outside the actions there are.
      act(robot, { type: "unknown" } as never);
    }).toThrow();
  });
});
