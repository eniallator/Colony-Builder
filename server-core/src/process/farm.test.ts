import {
  getWorldConfig,
  plantTypes,
  regionPosToId,
  setWorldConfig,
  TILE_BOUNDS,
  tileToId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  type Item,
  type Pos,
  type Tile,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { rollDrop } from "../task/helpers.ts";
import { tendField } from "./farm.ts";

vi.mock("../task/helpers.ts", () => ({ rollDrop: vi.fn() }));

const config = getWorldConfig();
const [plant] = plantTypes;
const [ground = raise(new Error("The plant grows nowhere"))] =
  config.structures.placeableOn[plant] ?? [];
const { reach } = config.farming;
const { growth } = config.structures;
const now = 100;
const harvest: Item = { type: "log", count: 2 };

// A farm three tiles each way, whose field starts at `first`.
const bounds = vector.multiply(TILE_BOUNDS, 3);
const position: Pos = [8.5, 8.5];
const side = 3 + 2 * reach;
const first = vector.sub(position, (side - 1) / 2);
const second = vector.add(first, [1, 0]);
const plotCount = side ** 2 - 3 ** 2;

const scene = (tile: Tile = ground) => {
  const world = new World();
  const { regionSideLength } = config.world;
  world.terrain.add(
    regionPosToId(unsafeRegionPos([0, 0])),
    typedRange(regionSideLength ** 2).map(() => tileToId(tile))
  );
  const farm = world.entities.spawn({ position, bounds });
  const tend = () => tendField(world, farm, plant, now);
  const at = (plot: Pos) => world.structures.structureAt(plot, plant);
  return { world, tend, at };
};

beforeEach(() => {
  setWorldConfig(config);
  vi.mocked(rollDrop).mockReset().mockReturnValue(harvest);
});

describe("tendField", () => {
  it("sows the first plot, to be grown after the plant's time", () => {
    const { tend, at } = scene();

    expect(tend()).toEqual([]);

    expect(at(first)?.data).toEqual({
      growthEndsAt: now + growth[plant].duration,
    });
    expect(at(second)).toBeNull();
  });

  it("sows one plot at a time round the farm, never on it", () => {
    const { tend, at } = scene();

    for (const _ of typedRange(plotCount + 1)) tend();

    const sown = typedRange(side ** 2).filter(
      i => at(vector.add(first, [i % side, Math.floor(i / side)])) != null
    );
    expect(sown).toHaveLength(plotCount);
    expect(at(position)).toBeNull();
  });

  it("passes over a plot with something on it", () => {
    const { world, tend, at } = scene();
    world.structures.addStructureAt(first, {
      type: "conveyor",
      data: { facing: "right", length: config.world.subTileSideLength },
    });

    tend();

    expect(at(second)).not.toBeNull();
  });

  it("sows nothing on ground the plant doesn't grow on", () => {
    const { tend, at } = scene("water");

    tend();

    expect(at(first)).toBeNull();
  });

  it("sows nothing of a plant which grows nowhere", () => {
    setWorldConfig({
      ...config,
      structures: { ...config.structures, placeableOn: {} },
    });
    const { tend, at } = scene();

    tend();

    expect(at(first)).toBeNull();
  });

  it("sows a free plot before harvesting a grown one", () => {
    const { world, tend, at } = scene();
    world.structures.addStructureAt(first, { type: plant, data: undefined });

    expect(tend()).toEqual([]);

    expect(at(first)?.data).toBeUndefined();
    expect(at(second)).not.toBeNull();
    expect(rollDrop).not.toHaveBeenCalled();
  });

  // A field with no free plot, all still growing but for the second, as given.
  const full = (data?: { growthEndsAt: number }) => {
    const planted = scene();
    for (const _ of typedRange(plotCount)) planted.tend();
    planted.world.structures.deleteStructure(...worldPosToRegionIds(second));
    planted.world.structures.addStructureAt(second, { type: plant, data });
    return planted;
  };
  const sownNow = { growthEndsAt: now + growth[plant].duration };

  it.each([
    ["sown and now grown", { growthEndsAt: now }],
    ["wild", undefined],
  ])("harvests a plant which is %s, sowing its plot again", (_name, data) => {
    const { tend, at } = full(data);

    const given = config.drops.structures[plant] ?? [];

    expect(tend()).toEqual(given.map(() => harvest));

    expect(vi.mocked(rollDrop).mock.calls.map(([drop]) => drop)).toEqual(given);
    expect(at(second)?.data).toEqual(sownNow);
  });

  it("leaves a full field which is still growing", () => {
    const { tend, at } = full({ growthEndsAt: now + 1 });

    expect(tend()).toEqual([]);

    expect(at(second)?.data).toEqual({ growthEndsAt: now + 1 });
  });

  it("gets nothing from a plant with nothing to give", () => {
    const { tend, at } = full();
    setWorldConfig({
      ...config,
      drops: { ...config.drops, structures: {} },
    });

    expect(tend()).toEqual([]);

    expect(at(second)?.data).toEqual(sownNow);
  });
});
