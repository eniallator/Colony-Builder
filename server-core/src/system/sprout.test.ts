import {
  defaultWorldConfig,
  regionPosToId,
  setWorldConfig,
  TILE_BOUNDS,
  tiles,
  tileToId,
  unsafeRegionPos,
  World,
  type Pos,
} from "@colony-builder/shared";
import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byChance } from "../terrain/chance.ts";
import { besideOf, lakesideGrowths } from "../terrain/lakeside.ts";
import { sproutSystem } from "./sprout.ts";

vi.mock("../terrain/chance.ts", () => ({ byChance: vi.fn() }));
vi.mock("../terrain/lakeside.ts", () => ({
  besideOf: vi.fn(),
  lakesideGrowths: vi.fn(),
}));

const type = "obsidian";
const growth = { type, chance: 0.5, sproutChance: 0.1 } as const;
const { interval } = defaultWorldConfig.sprouting;
const { duration } = defaultWorldConfig.structures.growth[type];
const { regionSideLength } = defaultWorldConfig.world;
// The middle of the one tile which can sprout, and of the one next to it.
const centre: Pos = [5.5, 5.5];
const neighbour: Pos = [6.5, 5.5];

const scene = () => {
  const world = new World();
  world.terrain.add(
    regionPosToId(unsafeRegionPos([0, 0])),
    typedRange(regionSideLength ** 2).map(() => tileToId(tiles[0]))
  );
  const tick = (lastFrame = interval - 1, now = interval) => {
    sproutSystem({
      world,
      time: { start: 0, lastFrame, now, delta: now - lastFrame },
      players: new Map(),
      lastPositions: new Map(),
    });
  };
  const at = (pos: Pos) => world.structures.structureAt(pos);
  return { world, tick, at };
};

beforeEach(() => {
  setWorldConfig({
    ...defaultWorldConfig,
    sprouting: { interval, lakeside: { lava: growth } },
  });
  vi.spyOn(Math, "random").mockReturnValue(0);
  vi.mocked(besideOf).mockReset().mockReturnValue([neighbour]);
  vi.mocked(lakesideGrowths)
    .mockReset()
    .mockImplementation(pos =>
      vector.equals(pos, vector.floor(centre)) ? [growth] : []
    );
  vi.mocked(byChance)
    .mockReset()
    .mockImplementation(options => options[0]);
});

afterEach(() => {
  vi.restoreAllMocks();
  setWorldConfig(defaultWorldConfig);
});

describe("sproutSystem", () => {
  it("starts a growth where one can be, to be grown after its time", () => {
    const { tick, at } = scene();

    tick();

    expect(at(centre)).toMatchObject({
      type,
      data: { growthEndsAt: interval + duration },
    });
  });

  it("rolls between the chances of sprouting there", () => {
    const { tick } = scene();

    tick();

    expect(byChance).toHaveBeenCalledWith(
      [{ type, chance: growth.sproutChance }],
      0
    );
  });

  it("looks for what can grow on the terrain of the world", () => {
    const { world, tick } = scene();

    tick();

    const [, tileAt] = vi.mocked(lakesideGrowths).mock.calls[0] ?? [];
    expect(tileAt?.(centre)).toEqual(world.terrain.optTileAt(centre));
  });

  it("leaves alone the regions which aren't simulated", () => {
    const { world, tick } = scene();
    world.simulateAround([], 1);

    tick();

    expect(lakesideGrowths).not.toHaveBeenCalled();
  });

  it("does nothing between intervals", () => {
    const { tick } = scene();

    tick(interval, interval + 1);

    expect(lakesideGrowths).not.toHaveBeenCalled();
  });

  it("skips the tiles whose roll nothing could land in", () => {
    vi.mocked(Math.random).mockReturnValue(growth.sproutChance);
    const { tick } = scene();

    tick();

    expect(lakesideGrowths).not.toHaveBeenCalled();
  });

  it("starts nothing when chance picks none", () => {
    vi.mocked(byChance).mockReturnValue(undefined);
    const { tick, at } = scene();

    tick();

    expect(at(centre)).toBeNull();
  });

  it("starts nothing on a taken tile", () => {
    const { world, tick, at } = scene();
    world.structures.addStructureAt(centre, { type: "bones" });

    tick();

    expect(at(centre)?.type).toBe("bones");
  });

  it("starts nothing next to another which sprouts", () => {
    const { world, tick, at } = scene();
    world.structures.addStructureAt(neighbour, { type });

    tick();

    expect(at(centre)).toBeNull();
  });

  it("starts one next to something which doesn't sprout", () => {
    const { world, tick, at } = scene();
    world.structures.addStructureAt(neighbour, { type: "bones" });
    world.entities.spawn({ position: neighbour, bounds: TILE_BOUNDS });

    tick();

    expect(at(centre)?.type).toBe(type);
  });
});
