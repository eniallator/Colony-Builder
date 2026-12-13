import {
  addTasks,
  createPile,
  createPlayer,
  createRobot,
  TASK_MODES,
  unsafeTaskId,
  World,
  type EntityId,
  type Task,
  type TaskAction,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { handleTaskAction } from "./actionHandler.ts";

const drop = (x: number): Task => ({
  type: "dropInventory",
  target: Vector.create(x, 0),
});
const gatherEntity = (id: EntityId, endsAt?: number): Task => ({
  type: "gatherEntity",
  id,
  endsAt,
});
// Nothing is there to gather in an empty world.
const impossible: Task = {
  type: "gatherTile",
  target: Vector.create(3, 4),
  endsAt: undefined,
};

// A player and a robot, with a way for the player to act on task lists.
const setup = () => {
  const world = new World();
  const player = createPlayer(world);
  const robot = createRobot(world);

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

  /** Gives `id` the tasks as they are, and has it walking somewhere. */
  const busy = (id: EntityId, ...tasks: Task[]) => {
    addTasks(listOf(id), tasks);
    const destination = Vector.create(1, 1);
    world.entities.add(id, "destination", destination);
    world.entities.flushDirtyEntities();
    return destination;
  };

  return {
    world,
    player,
    robot,
    tasksOf,
    idsOf,
    idAt,
    listOf,
    act,
    add,
    busy,
  };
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

      expect(world.entities.flushDirtyEntities()).toEqual([robot]);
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

    it("queues gathering a robot", () => {
      const { player, robot, add, tasksOf } = setup();

      add(player, gatherEntity(robot));

      expect(tasksOf(player)).toEqual([gatherEntity(robot)]);
    });

    it("does not let a player or a robot gather a player", () => {
      const { world, player, robot, add, tasksOf } = setup();

      add(player, gatherEntity(createPlayer(world)));
      add(robot, gatherEntity(player));

      expect(tasksOf(player)).toEqual([]);
      expect(tasksOf(robot)).toEqual([]);
    });

    it("does not let a robot gather itself", () => {
      const { robot, add, tasksOf } = setup();

      add(robot, gatherEntity(robot));

      expect(tasksOf(robot)).toEqual([]);
    });

    it("lets a player or a robot pick a pile up", () => {
      const { world, player, robot, add, tasksOf } = setup();
      const pile = createPile(world, Vector.create(3, 4));

      add(player, gatherEntity(pile));
      add(robot, gatherEntity(pile));

      expect(tasksOf(player)).toEqual([gatherEntity(pile)]);
      expect(tasksOf(robot)).toEqual([gatherEntity(pile)]);
    });

    it("does not take the requested progress on trust", () => {
      const { player, robot, add, tasksOf } = setup();

      add(player, gatherEntity(robot, 0));

      expect(tasksOf(player)).toEqual([gatherEntity(robot)]);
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
      const { world, player, robot, act, busy, tasksOf } = setup();
      busy(robot, gatherEntity(player, 5));

      act(robot, { type: "add", tasks: [drop(1)], index: 0 });

      expect(tasksOf(robot)).toEqual([drop(1), gatherEntity(player)]);
      expect(world.entities.optGet(robot, "destination")).toBeUndefined();
    });

    it("leaves a task be for a drop on the spot put in front of it", () => {
      const { world, player, robot, act, busy, tasksOf } = setup();
      const destination = busy(player, gatherEntity(robot, 5));
      const onTheSpot: Task = { type: "dropInventory" };

      act(player, { type: "add", tasks: [onTheSpot], index: 0 });

      expect(tasksOf(player)).toEqual([onTheSpot, gatherEntity(robot, 5)]);
      expect(world.entities.get(player, "destination")).toBe(destination);
    });

    const transfer = (
      targetId: EntityId,
      direction: "give" | "take"
    ): Task => ({ type: "transferInventory", targetId, direction });

    it("lets a player or a robot give to a player", () => {
      const { world, player, robot, add, tasksOf } = setup();
      const other = createPlayer(world);

      add(player, transfer(other, "give"));
      add(robot, transfer(player, "give"));

      expect(tasksOf(player)).toEqual([transfer(other, "give")]);
      expect(tasksOf(robot)).toEqual([transfer(player, "give")]);
    });

    it("takes nothing from a player", () => {
      const { world, player, robot, add, tasksOf } = setup();

      add(player, transfer(createPlayer(world), "take"));
      add(robot, transfer(player, "take"));

      expect(tasksOf(player)).toEqual([]);
      expect(tasksOf(robot)).toEqual([]);
    });

    it.each(["give", "take"] as const)(
      "does not let a robot %s to or from itself",
      direction => {
        const { robot, add, tasksOf } = setup();

        add(robot, transfer(robot, direction));

        expect(tasksOf(robot)).toEqual([]);
      }
    );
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
      const { world, player, robot, act, busy, tasksOf, idAt } = setup();
      const destination = busy(robot, gatherEntity(player, 5), drop(1));

      act(robot, { type: "remove", ids: [idAt(robot, 1)] });

      expect(tasksOf(robot)).toEqual([gatherEntity(player, 5)]);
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

      return context;
    };

    it("moves the task to the index, keeping its id", () => {
      const { robot, tasksOf, listOf } = moveLast(1);

      expect(tasksOf(robot)).toEqual([drop(1), drop(3), drop(2)]);
      expect(listOf(robot).tasks.get(unsafeTaskId(2))).toEqual(drop(3));
    });

    it("moves a task to the end given an index past it", () => {
      const { robot, act, busy, tasksOf, idsOf } = setup();
      busy(robot, drop(1), drop(2));
      const [taskId = unsafeTaskId(0)] = idsOf(robot);

      act(robot, { type: "reorder", taskId, index: 99 });

      expect(tasksOf(robot)).toEqual([drop(2), drop(1)]);
    });

    it("ignores an id which is not in the list", () => {
      const { robot, act, busy, tasksOf } = setup();
      busy(robot, drop(1), drop(2));

      act(robot, { type: "reorder", taskId: unsafeTaskId(99), index: 0 });

      expect(tasksOf(robot)).toEqual([drop(1), drop(2)]);
    });

    it("loses the progress and destination of a task moved from first", () => {
      const { world, player, robot, act, busy, tasksOf, idsOf } = setup();
      busy(robot, gatherEntity(player, 5), drop(1));
      const [taskId = unsafeTaskId(0)] = idsOf(robot);

      act(robot, { type: "reorder", taskId, index: 1 });

      expect(tasksOf(robot)).toEqual([drop(1), gatherEntity(player)]);
      expect(world.entities.optGet(robot, "destination")).toBeUndefined();
    });
  });

  describe("setMode", () => {
    it.each(TASK_MODES)("sets the mode to %s, and sends it", mode => {
      const { world, robot, act, listOf } = setup();
      world.entities.flushDirtyEntities();

      act(robot, { type: "setMode", mode });

      expect(listOf(robot).mode).toBe(mode);
      expect(world.entities.flushDirtyEntities()).toEqual([robot]);
    });

    it("sets it on the player's own list", () => {
      const { player, act, listOf } = setup();

      act(player, { type: "setMode", mode: "once" });

      expect(listOf(player).mode).toBe("once");
    });

    it.each(["once", "loop"] as const)(
      "keeps the tasks, and the first one going, on %s",
      mode => {
        const { world, player, robot, act, busy, tasksOf } = setup();
        const destination = busy(robot, gatherEntity(player, 5), drop(1));

        act(robot, { type: "setMode", mode });

        expect(tasksOf(robot)).toEqual([gatherEntity(player, 5), drop(1)]);
        expect(world.entities.get(robot, "destination")).toBe(destination);
      }
    );

    it("loses the progress and destination of the first task on rest", () => {
      const { world, player, robot, act, busy, tasksOf } = setup();
      busy(robot, gatherEntity(player, 5), drop(1));

      act(robot, { type: "setMode", mode: "rest" });

      expect(tasksOf(robot)).toEqual([gatherEntity(player), drop(1)]);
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
      const other = createPlayer(world);
      busy(other, drop(0), drop(1));
      const { mode } = listOf(other);
      const tasks = [...listOf(other).tasks];

      act(other, action as TaskAction);

      expect([...listOf(other).tasks]).toEqual(tasks);
      expect(listOf(other).mode).toBe(mode);
      expect(world.entities.flushDirtyEntities()).toEqual([]);
    }
  );

  it("ignores an entity with no task list", () => {
    const { world, add } = setup();
    const id = world.entities.spawn({ type: "robot" });
    world.entities.flushDirtyEntities();

    add(id, drop(1));

    expect(world.entities.optGet(id, "taskList")).toBeUndefined();
    expect(world.entities.flushDirtyEntities()).toEqual([]);
  });

  it("throws for an action it doesn't know", () => {
    const { robot, act } = setup();

    expect(() => {
      // as-never-needed: it has to be outside the actions there are.
      act(robot, { type: "unknown" } as never);
    }).toThrow();
  });
});
