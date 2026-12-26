import {
  defaultWorldConfig,
  setWorldConfig,
  type Pos,
  type Tile,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { besideOf, lakesideGrowths } from "./lakeside.ts";

const ground: Tile = "basalt";
const lake: Tile = "lava";
const growth = { type: "obsidian", chance: 0.5, sproutChance: 0.1 } as const;
const here: Pos = [4, 7];

// A tile of `under` here, with `beside` at `offset` from it, and ground round.
const tilesWith =
  (beside: Tile, offset: Pos = [1, 0], under: Tile = ground) =>
  (pos: Pos): Tile => {
    if (vector.equals(pos, here)) return under;
    return vector.equals(pos, vector.add(here, offset)) ? beside : ground;
  };

beforeEach(() => {
  setWorldConfig({
    ...defaultWorldConfig,
    sprouting: {
      ...defaultWorldConfig.sprouting,
      lakeside: { [lake]: growth },
    },
    structures: {
      ...defaultWorldConfig.structures,
      placeableOn: { [growth.type]: [ground] },
    },
  });
});

describe("besideOf", () => {
  it("gives the four positions a tile away", () => {
    expect(besideOf(here)).toHaveLength(4);
    expect(besideOf(here)).toEqual(
      expect.arrayContaining([
        [5, 7],
        [3, 7],
        [4, 8],
        [4, 6],
      ])
    );
  });
});

describe("lakesideGrowths", () => {
  it.each(besideOf([0, 0]))("grows beside its lake, at %s,%s", (x, y) => {
    expect(lakesideGrowths(here, tilesWith(lake, [x, y]))).toEqual([growth]);
  });

  it("grows nothing with its lake only at a corner", () => {
    expect(lakesideGrowths(here, tilesWith(lake, [1, 1]))).toEqual([]);
  });

  it("grows nothing away from its lake", () => {
    expect(lakesideGrowths(here, tilesWith("water"))).toEqual([]);
  });

  it("doesn't look beside a tile nothing can grow on", () => {
    const tileAt = vi.fn(tilesWith(lake, [1, 0], "grass"));

    expect(lakesideGrowths(here, tileAt)).toEqual([]);
    expect(tileAt).toHaveBeenCalledOnce();
  });

  it("grows nothing where no tile is known", () => {
    expect(lakesideGrowths(here, () => undefined)).toEqual([]);
  });

  it("grows nothing with nothing to grow on", () => {
    setWorldConfig({
      ...defaultWorldConfig,
      structures: { ...defaultWorldConfig.structures, placeableOn: {} },
    });

    expect(lakesideGrowths(here, tilesWith(lake))).toEqual([]);
  });
});
