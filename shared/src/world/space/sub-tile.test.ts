import { afterEach, describe, expect, it } from "vitest";

import {
  defaultWorldConfig,
  setWorldConfig,
  type WorldConfig,
} from "../../config/index.ts";
import {
  encSubTileId,
  relativePosToSubTilePos,
  subTileIdToPos,
  subTilePosToId,
  subTilePosToRelativePos,
  unsafeSubTilePos,
} from "./sub-tile.ts";

// The default config, with `world` changed.
const withWorld = (world: Partial<WorldConfig["world"]>): WorldConfig => ({
  ...defaultWorldConfig,
  world: { ...defaultWorldConfig.world, ...world },
});

afterEach(() => {
  setWorldConfig(defaultWorldConfig);
});

describe("subTilePosToId / subTileIdToPos", () => {
  const { regionSideLength, subTileSideLength } = defaultWorldConfig.world;
  const extent = regionSideLength * subTileSideLength;

  it("counts the steps of a region row by row", () => {
    expect(subTilePosToId(unsafeSubTilePos([0, 0]))).toBe(0);
    expect(subTilePosToId(unsafeSubTilePos([1, 2]))).toBe(2 * extent + 1);
    expect(subTilePosToId(unsafeSubTilePos([extent - 1, extent - 1]))).toBe(
      extent ** 2 - 1
    );
  });

  it("unpacks an id back into its position", () => {
    expect(subTileIdToPos(subTilePosToId(unsafeSubTilePos([1, 2])))).toEqual([
      1, 2,
    ]);
    expect(
      subTileIdToPos(subTilePosToId(unsafeSubTilePos([extent - 8, 17])))
    ).toEqual([extent - 8, 17]);
  });

  it("takes its row length from the region's side and the steps in a tile", () => {
    setWorldConfig(withWorld({ regionSideLength: 3, subTileSideLength: 5 }));

    expect(subTilePosToId(unsafeSubTilePos([1, 2]))).toBe(2 * 15 + 1);
    expect(subTileIdToPos(subTilePosToId(unsafeSubTilePos([14, 13])))).toEqual([
      14, 13,
    ]);
  });
});

describe("relativePosToSubTilePos / subTilePosToRelativePos", () => {
  const { subTileSideLength } = defaultWorldConfig.world;

  it("measures a position in a region in steps of a tile", () => {
    expect(relativePosToSubTilePos([0, 0])).toEqual([0, 0]);
    expect(relativePosToSubTilePos([1.5, 3])).toEqual([
      1.5 * subTileSideLength,
      3 * subTileSideLength,
    ]);
  });

  it("rounds down to the sub-tile position", () => {
    expect(relativePosToSubTilePos([1 / subTileSideLength + 0.01, 0])).toEqual([
      1, 0,
    ]);
  });

  it("takes its steps from the sub-tile side length, not the region's", () => {
    setWorldConfig(withWorld({ regionSideLength: 3, subTileSideLength: 4 }));

    expect(relativePosToSubTilePos([1.5, 2])).toEqual([6, 8]);
    expect(subTilePosToRelativePos(unsafeSubTilePos([6, 8]))).toEqual([1.5, 2]);
  });

  it("is inverted by subTilePosToRelativePos", () => {
    expect(subTilePosToRelativePos(relativePosToSubTilePos([2.5, 7]))).toEqual([
      2.5, 7,
    ]);
  });
});

describe("encSubTileId", () => {
  const { regionSideLength, subTileSideLength } = defaultWorldConfig.world;
  const maxId = (regionSideLength * subTileSideLength) ** 2 - 1;

  it("accepts whole numbers up to the last step of a region", () => {
    expect(encSubTileId.guard(0)).toBe(true);
    expect(encSubTileId.guard(maxId)).toBe(true);
  });

  it("rejects anything else", () => {
    expect(encSubTileId.guard(-1)).toBe(false);
    expect(encSubTileId.guard(maxId + 1)).toBe(false);
    expect(encSubTileId.guard(1.5)).toBe(false);
    expect(encSubTileId.guard("1")).toBe(false);
  });

  it("is as wide as the last step of a region needs", () => {
    setWorldConfig(withWorld({ regionSideLength: 2, subTileSideLength: 2 }));
    expect(
      encSubTileId.encode(subTilePosToId(unsafeSubTilePos([3, 3])))
    ).toHaveLength(1);

    setWorldConfig(withWorld({ regionSideLength: 20, subTileSideLength: 20 }));
    expect(
      encSubTileId.encode(subTilePosToId(unsafeSubTilePos([399, 399])))
    ).toHaveLength(4);
  });

  it("fails when a region has more steps than four bytes count", () => {
    setWorldConfig(
      withWorld({ regionSideLength: 2 ** 16 + 1, subTileSideLength: 1 })
    );

    expect(() => encSubTileId.guard(0)).toThrow("too many");
  });
});
