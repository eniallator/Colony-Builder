import {
  defaultWorldConfig,
  regionPosToId,
  setWorldConfig,
  subTilePosToId,
  unsafeEntityId,
  unsafeRegionPos,
  unsafeSubTilePos,
  unsafeTilePos,
  World,
  type Pos,
  type Task,
} from "@colony-builder/shared";
import { flatGenerator } from "@colony-builder/shared/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { isTargetLoaded, noteTarget } from "./targets.ts";

beforeAll(() => {
  setWorldConfig(defaultWorldConfig);
});

const near: Pos = [1, 1];
// In a region which is not loaded.
const far: Pos = [defaultWorldConfig.world.regionSideLength * 5, 1];
const home = regionPosToId(unsafeRegionPos([0, 0]));
const away = regionPosToId(unsafeRegionPos([5, 0]));
const subTileId = subTilePosToId(unsafeSubTilePos([0, 0]));
const gone = unsafeEntityId(99);

const loadedWorld = () => {
  const world = new World();
  world.loadRegions([home], flatGenerator);
  return world;
};

// The tasks which are aimed at an entity.
const aimedAt = (id: typeof gone, seenAt?: Pos): Task[] => [
  { type: "gather", target: { domain: "entity", id }, seenAt },
  { type: "transferInventory", targetId: id, direction: "give", seenAt },
  { type: "workProcess", processor: id, seenAt },
];

// The tasks which are aimed at a place.
const aimedTo = (pos: Pos, region: typeof home): Task[] => [
  {
    type: "gather",
    target: { domain: "tile", pos: unsafeTilePos(pos) },
  },
  {
    type: "gather",
    target: { domain: "structure", regionId: region, subTileId },
  },
  { type: "dropInventory", target: pos },
  { type: "place", kind: { domain: "entity", type: "robot" }, target: pos },
  {
    type: "place",
    kind: { domain: "structure", type: "conveyor" },
    target: near,
    end: pos,
  },
];

describe("noteTarget", () => {
  it.each(aimedAt(unsafeEntityId(0)))(
    "notes where the entity of a $type task is",
    task => {
      const world = new World();
      world.entities.spawn({ position: far });

      noteTarget(world, task);

      expect(task).toMatchObject({ seenAt: far });
    }
  );

  it("keeps what was noted once the entity can't be seen", () => {
    const [task] = aimedAt(gone, far);

    noteTarget(new World(), task ?? { type: "dropInventory" });

    expect(task).toMatchObject({ seenAt: far });
  });

  it("notes nothing on a task aimed at no entity", () => {
    const task: Task = { type: "dropInventory", target: far };

    noteTarget(new World(), task);

    expect(task).toEqual({ type: "dropInventory", target: far });
  });
});

describe("isTargetLoaded", () => {
  it.each(aimedTo(near, home))("is so for $type where loaded", task => {
    expect(isTargetLoaded(loadedWorld(), task)).toBe(true);
  });

  it.each(aimedTo(far, away))("is not so for $type where not", task => {
    expect(isTargetLoaded(loadedWorld(), task)).toBe(false);
  });

  it.each(aimedAt(gone, far))(
    "is not so for a $type task whose entity was last seen where not",
    task => {
      expect(isTargetLoaded(loadedWorld(), task)).toBe(false);
    }
  );

  it.each([...aimedAt(gone, near), ...aimedAt(gone)])(
    "is so for a $type task whose entity has gone",
    task => {
      expect(isTargetLoaded(loadedWorld(), task)).toBe(true);
    }
  );

  it("is so for an entity which is here, wherever it was before", () => {
    const world = loadedWorld();
    const id = world.entities.spawn({ position: near });

    for (const task of aimedAt(id, far)) {
      expect(isTargetLoaded(world, task)).toBe(true);
    }
  });

  it.each<Task>([
    { type: "dropInventory" },
    {
      type: "gather",
      target: {
        domain: "port",
        id: gone,
        spot: { tile: [0, 0], side: "up" },
      },
    },
  ])("is so for a $type task with nowhere known to be", task => {
    expect(isTargetLoaded(new World(), task)).toBe(true);
  });
});
