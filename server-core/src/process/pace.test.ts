import {
  allEntityTypes,
  getWorldConfig,
  unsafeEntityId,
  World,
  type ActiveProcess,
  type EntityType,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { typedKeys, typedToEntries } from "niall-utils/data";
import { describe, expect, it } from "vitest";

import { pacedBy, workDurationOf } from "./pace.ts";

const { processing, tasks } = getWorldConfig();

describe("workDurationOf", () => {
  it("is the dismantling duration for something being taken apart", () => {
    const world = new World();
    const id = world.entities.spawn({
      process: {
        type: "dismantling",
        progress: 0,
        previous: { type: "idle" },
      },
    });

    expect(workDurationOf(world, id)).toBe(tasks.dismantleDuration);
  });

  it("is the building duration of what a site will be", () => {
    const built =
      typedKeys(processing.construction).find(
        (type): type is Exclude<EntityType, "site"> => type !== "site"
      ) ?? raise(new Error("Nothing can be built"));
    const world = new World();
    const id = world.entities.spawn({
      type: "site",
      result: { type: built },
    });

    expect(workDurationOf(world, id)).toBe(
      processing.construction[built]?.duration
    );
  });

  it("is the processor's duration for what processes", () => {
    const [type, { duration }] =
      typedToEntries(
        processing.processors as Required<typeof processing.processors>
      )[0] ?? raise(new Error("Nothing processes"));
    const world = new World();
    const id = world.entities.spawn({ type });

    expect(workDurationOf(world, id)).toBe(duration);
  });

  it("is nothing for what processes nothing", () => {
    const type =
      allEntityTypes.find(tpe => processing.processors[tpe] == null) ??
      raise(new Error("Every type processes"));
    const world = new World();
    const id = world.entities.spawn({ type });

    expect(workDurationOf(world, id)).toBeUndefined();
  });

  it("is nothing for what has no type", () => {
    const world = new World();

    expect(workDurationOf(world, world.entities.spawn())).toBeUndefined();
  });
});

describe("pacedBy", () => {
  const duration = 10;
  const now = 4;
  const recipe = findRecipeId();
  const process: ActiveProcess = { type: "crafting", recipe, progress: 0.5 };
  const workerSet = (count: number) =>
    new Set(Array.from({ length: count }, (_, i) => unsafeEntityId(i)));

  // Each worker adds less than the one before: the nth adds 1/n of the first.
  it.each([
    [1, 1],
    [2, 1 + 1 / 2],
    [3, 1 + 1 / 2 + 1 / 3],
    [4, 1 + 1 / 2 + 1 / 3 + 1 / 4],
  ])("with %s workers, works %s times as fast as one", (count, speed) => {
    const workers = workerSet(count);

    const paced = pacedBy(process, workers, duration, now);

    expect(paced.pace).toEqual({
      at: now,
      endsAt: now + (0.5 * duration) / speed,
      workers,
    });
  });

  it("keeps what it is, and the progress made so far", () => {
    const paced = pacedBy(process, workerSet(1), duration, now);

    expect(paced.progress).toBe(process.progress);
    expect(paced.recipe).toBe(recipe);
  });

  it("takes the progress made at the old pace into what it keeps", () => {
    const working = pacedBy(
      { ...process, progress: 0 },
      workerSet(1),
      duration,
      0
    );

    const paced = pacedBy(working, workerSet(2), duration, duration / 4);

    expect(paced.progress).toBeCloseTo(0.25);
  });

  it("never takes the progress past done", () => {
    const working = pacedBy(
      { ...process, progress: 0.9 },
      workerSet(1),
      duration,
      0
    );

    const paced = pacedBy(working, workerSet(1), duration, duration * 2);

    expect(paced.progress).toBe(1);
  });

  it("is left as far on as it is, with no workers", () => {
    const working = pacedBy(process, workerSet(1), duration, 0);

    const paced = pacedBy(working, new Set(), duration, duration / 10);

    expect(paced.pace).toBeUndefined();
    expect(paced.progress).toBeGreaterThan(process.progress);
  });
});
