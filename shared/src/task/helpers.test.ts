import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../config/index.ts";
import { unsafeEntityId } from "../world/entity/id.ts";
import { addTasks, cleanTask } from "./helpers.ts";
import { unsafeTaskId, type Task, type TaskList } from "./types.ts";

describe("cleanTask", () => {
  const started: Task = {
    type: "gatherEntity",
    id: unsafeEntityId(1),
    endsAt: 5,
  };

  it("clears the end time of a started task, leaving the original", () => {
    expect(cleanTask(started)).toEqual({ ...started, endsAt: undefined });
    expect(started.endsAt).toBe(5);
  });

  it("returns a task which has no end time as it is", () => {
    const task: Task = { type: "dropInventory", target: Vector.create(1, 2) };

    expect(cleanTask(task)).toBe(task);
  });
});

describe("addTasks", () => {
  const task: Task = { type: "dropInventory", target: Vector.create(1, 2) };
  const listFrom = (nextId: number): TaskList => ({
    tasks: new Map(),
    nextId: unsafeTaskId(nextId),
    mode: "loop",
  });
  const copies = (count: number) => Array.from({ length: count }, () => task);

  it("adds the tasks to the end, with ids counting up", () => {
    const list = listFrom(5);

    addTasks(list, copies(2));
    addTasks(list, copies(1));

    expect([...list.tasks.keys()]).toEqual([5, 6, 7]);
    expect(list.nextId).toBe(8);
  });

  it("puts the tasks in at the index given", () => {
    const list = listFrom(0);
    addTasks(list, copies(2));

    addTasks(list, copies(2), 1);

    expect([...list.tasks.keys()]).toEqual([0, 2, 3, 1]);
  });

  it("does not give out a removed id again straight away", () => {
    const list = listFrom(0);
    addTasks(list, copies(1));
    list.tasks.clear();

    addTasks(list, copies(1));

    expect([...list.tasks.keys()]).toEqual([1]);
  });

  it("wraps around after the last id a u16 holds, skipping those in use", () => {
    const list = listFrom(65_535);
    list.tasks.set(unsafeTaskId(0), task);

    addTasks(list, copies(2));

    expect([...list.tasks.keys()]).toEqual([0, 65_535, 1]);
  });

  it("leaves out the tasks there is no room for", () => {
    const list = listFrom(0);

    addTasks(list, copies(defaultDataConfig.tasks.maxTasks + 1));
    addTasks(list, copies(1));

    expect(list.tasks.size).toBe(defaultDataConfig.tasks.maxTasks);
  });

  it("adds nothing to a list already over the limit", () => {
    const list = listFrom(0);
    addTasks(list, copies(defaultDataConfig.tasks.maxTasks));
    list.tasks.set(unsafeTaskId(65_535), task);

    addTasks(list, copies(1));

    expect(list.tasks.size).toBe(defaultDataConfig.tasks.maxTasks + 1);
  });
});
