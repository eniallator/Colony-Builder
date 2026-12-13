import {
  createPile,
  createRobot,
  defaultDataConfig,
  itemTypes,
  unsafeEntityId,
  World,
  worldPosToRegionIds,
  type Process,
  type Task,
  type TaskList,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { currentTask, taskAnimation } from "./task-animation.ts";

const recipe = findRecipeId();
const [itemType] = itemTypes;
const active: Process = { type: "active", recipe, progress: 0.5 };
const [regionId, subRegionId] = worldPosToRegionIds(3, 4);
const here = Vector.zero(2);

const swing: Task = {
  type: "gatherTile",
  target: Vector.create(3, 4),
  endsAt: 10,
};
const drop: Task = { type: "dropInventory", target: Vector.zero(2) };

/** The task list of a new robot with `tasks`. */
const listOf = (...tasks: Task[]): TaskList => {
  const world = new World();
  return world.entities.get(createRobot(world, here.copy(), tasks), "taskList");
};

describe("currentTask", () => {
  it("is the task at the front", () => {
    expect(currentTask(listOf(drop, swing))).toEqual(drop);
  });

  it("is none for no tasks, or no task list", () => {
    expect(currentTask(listOf())).toBeUndefined();
    expect(currentTask(undefined)).toBeUndefined();
  });

  it("is none while the list rests", () => {
    expect(currentTask({ ...listOf(swing), mode: "rest" })).toBeUndefined();
  });
});

describe("taskAnimation on gathering", () => {
  const started: Task[] = [
    swing,
    { type: "gatherStructure", regionId, subRegionId, endsAt: 10 },
  ];
  const notStarted: Task[] = [
    { type: "gatherTile", target: Vector.create(3, 4) },
    { type: "gatherStructure", regionId, subRegionId },
  ];

  it.each(started)("gathers once a $type's swing has started", task => {
    expect(taskAnimation(new World(), here, task)).toBe("gather");
  });

  it.each(notStarted)("does nothing before a $type's swing starts", task => {
    expect(taskAnimation(new World(), here, task)).toBeUndefined();
  });
});

describe("taskAnimation on tasks which play none", () => {
  it.each<Task>([
    { type: "gatherEntity", id: unsafeEntityId(1) },
    drop,
    { type: "placeItem", itemType, target: Vector.zero(2) },
  ])("does nothing for a $type", task => {
    expect(taskAnimation(new World(), here, task)).toBeUndefined();
  });

  it("does nothing without a task", () => {
    expect(taskAnimation(new World(), here, undefined)).toBeUndefined();
  });

  it("throws on a task it does not know", () => {
    // as-never-needed: it has to be outside `Task`, so no typed value fits.
    const unknownTask = { type: "unknown" } as never;

    expect(() => taskAnimation(new World(), here, unknownTask)).toThrow(
      "Value not exhausted"
    );
  });
});

describe("taskAnimation on working a process", () => {
  /** A pile with `process`, and the task of working it. */
  const setup = (process: Process) => {
    const world = new World();
    const processor = createPile(world, Vector.zero(2));
    world.entities.add(processor, "process", process);
    const work: Task = { type: "workProcess", processor };
    // Right on the processor, which is in the middle of its tile.
    const beside = world.entities.get(processor, "position").copy();
    return { world, processor, work, beside };
  };

  it("processes in reach of a process under way", () => {
    const { world, work, beside } = setup(active);

    expect(taskAnimation(world, beside, work)).toBe("process");
  });

  it("gathers in reach of a process being taken apart", () => {
    const { world, work, beside } = setup({
      type: "dismantling",
      progress: 0,
      previous: { type: "idle" },
    });

    expect(taskAnimation(world, beside, work)).toBe("gather");
  });

  it("does nothing out of reach", () => {
    const { world, work, beside } = setup(active);

    expect(
      taskAnimation(
        world,
        beside.add(Vector.create(defaultDataConfig.tasks.radius * 2, 0)),
        work
      )
    ).toBeUndefined();
  });

  it.each<Process>([{ type: "idle" }, { type: "queued", recipe }])(
    "does nothing while the process is $type",
    process => {
      const { world, work, beside } = setup(process);

      expect(taskAnimation(world, beside, work)).toBeUndefined();
    }
  );

  it("does nothing once the processor has gone", () => {
    const { world, processor, work, beside } = setup(active);
    world.entities.despawn(processor);

    expect(taskAnimation(world, beside, work)).toBeUndefined();
  });
});
