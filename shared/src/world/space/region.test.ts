import { afterEach, describe, expect, it } from "vitest";

import {
  defaultDataConfig,
  setDataConfig,
  type DataConfig,
} from "../../config/index.ts";
import {
  encRegionId,
  encSubRegionId,
  regionIdsToWorldPos,
  regionIdToPos,
  regionPosToId,
  regionsAround,
  regionToWorldPos,
  relativePosToSubRegionPos,
  subRegionIdToPos,
  subRegionPosToId,
  subRegionPosToRelativePos,
  tileKeyToPos,
  tilePosToKey,
  worldPosToRegionIds,
  worldToRegionPos,
  type RegionId,
} from "./region.ts";

describe("regionPosToId / regionIdToPos", () => {
  it("packs x into the high 32 bits and y into the low 32 bits", () => {
    expect(regionPosToId(0, 0)).toBe(0n);
    expect(regionPosToId(1, 2)).toBe((1n << 32n) | 2n);
    expect(regionPosToId(-3, 7)).toBe((0xfffffffdn << 32n) | 7n);
  });

  it("unpacks an id back into numbers", () => {
    const id = ((0xfffffffdn << 32n) | 7n) as RegionId;

    expect(regionIdToPos(id)).toEqual([-3, 7]);
  });

  it("round-trips the full i32 range", () => {
    const min = -(2 ** 31);
    const max = 2 ** 31 - 1;

    expect(regionIdToPos(regionPosToId(min, max))).toEqual([min, max]);
    expect(regionIdToPos(regionPosToId(max, min))).toEqual([max, min]);
  });
});

describe("tilePosToKey / tileKeyToPos", () => {
  // The first and last tile of the furthest regions each way.
  const side = defaultDataConfig.world.regionSideLength;
  const min = -(2 ** 31) * side;
  const max = 2 ** 31 * side - 1;

  it.each([
    [0, 0],
    [-3, 7],
    [min, max],
    [max, min],
  ])("round-trips the tile at %s, %s", (x, y) => {
    expect(tileKeyToPos(tilePosToKey(x, y))).toEqual([x, y]);
  });

  it("tells apart tiles which share their low 32 bits", () => {
    expect(tilePosToKey(2 ** 32, 0)).not.toBe(tilePosToKey(0, 0));
  });
});

describe("worldToRegionPos", () => {
  it("maps every position in a region to that region", () => {
    expect(worldToRegionPos(0, 0)).toEqual([0, 0]);
    expect(
      worldToRegionPos(defaultDataConfig.world.regionSideLength - 0.5, 1)
    ).toEqual([0, 0]);
    expect(
      worldToRegionPos(
        defaultDataConfig.world.regionSideLength,
        2 * defaultDataConfig.world.regionSideLength
      )
    ).toEqual([1, 2]);
  });

  it("rounds towards negative infinity", () => {
    expect(
      worldToRegionPos(-0.5, -defaultDataConfig.world.regionSideLength)
    ).toEqual([-1, -1]);
    expect(
      worldToRegionPos(-defaultDataConfig.world.regionSideLength - 0.5, 0)
    ).toEqual([-2, 0]);
  });
});

describe("regionsAround", () => {
  it("lists the square of regions in x-major order", () => {
    expect(regionsAround(0, 0, 2).map(regionIdToPos)).toEqual([
      [-1, -1],
      [-1, 0],
      [0, -1],
      [0, 0],
    ]);
  });

  it("is centred on the given region", () => {
    const ids = regionsAround(3, -2, 4);

    expect(ids).toHaveLength(16);
    expect(ids[0]).toBe(regionPosToId(1, -4));
    expect(ids.at(-1)).toBe(regionPosToId(4, -1));
  });

  it("is empty for a side length of zero", () => {
    expect(regionsAround(0, 0, 0)).toEqual([]);
  });
});

describe("regionToWorldPos", () => {
  it("gives the world position of a region's corner", () => {
    expect(regionToWorldPos(0, 0)).toEqual([0, 0]);
    expect(regionToWorldPos(2, -1)).toEqual([
      2 * defaultDataConfig.world.regionSideLength,
      -defaultDataConfig.world.regionSideLength,
    ]);
  });

  it("is inverted by worldToRegionPos", () => {
    expect(worldToRegionPos(...regionToWorldPos(-3, 5))).toEqual([-3, 5]);
  });
});

describe("encRegionId", () => {
  it("accepts a u64 bigint", () => {
    expect(encRegionId.guard(0n)).toBe(true);
    expect(encRegionId.guard(regionPosToId(3, -4))).toBe(true);
    expect(encRegionId.guard(2n ** 64n - 1n)).toBe(true);
  });

  it("rejects values that are not a u64 bigint", () => {
    expect(encRegionId.guard(0)).toBe(false);
    expect(encRegionId.guard("0,0")).toBe(false);
    expect(encRegionId.guard(-1n)).toBe(false);
    expect(encRegionId.guard(2n ** 64n)).toBe(false);
  });

  it("encodes as two little-endian i32s", () => {
    expect(encRegionId.encode(regionPosToId(1, -2))).toEqual(
      Uint8Array.of(1, 0, 0, 0, 0xfe, 0xff, 0xff, 0xff)
    );
  });

  it("round-trips", () => {
    const id = regionPosToId(-70000, 123456);

    expect(encRegionId.decode(encRegionId.encode(id))).toBe(id);
  });

  it("returns undefined for truncated bytes", () => {
    expect(encRegionId.decode(Uint8Array.of(1, 0, 0, 0))).toBeUndefined();
  });
});

/** The default config, with `world` changed. */
const withWorld = (world: Partial<DataConfig["world"]>): DataConfig => ({
  ...defaultDataConfig,
  world: { ...defaultDataConfig.world, ...world },
});

afterEach(() => {
  setDataConfig(defaultDataConfig);
});

describe("subRegionPosToId / subRegionIdToPos", () => {
  const { regionSideLength, subRegionSideLength } = defaultDataConfig.world;
  const extent = regionSideLength * subRegionSideLength;

  it("counts the steps of a region row by row", () => {
    expect(subRegionPosToId(0, 0)).toBe(0);
    expect(subRegionPosToId(1, 2)).toBe(extent + 2);
    expect(subRegionPosToId(extent - 1, extent - 1)).toBe(extent ** 2 - 1);
  });

  it("unpacks an id back into its position", () => {
    expect(subRegionIdToPos(subRegionPosToId(1, 2))).toEqual([1, 2]);
    expect(subRegionIdToPos(subRegionPosToId(extent - 8, 17))).toEqual([
      extent - 8,
      17,
    ]);
  });

  it("takes its row length from the region's side and the steps in a tile", () => {
    setDataConfig(withWorld({ regionSideLength: 3, subRegionSideLength: 5 }));

    expect(subRegionPosToId(1, 2)).toBe(15 + 2);
    expect(subRegionIdToPos(subRegionPosToId(14, 13))).toEqual([14, 13]);
  });
});

describe("relativePosToSubRegionPos / subRegionPosToRelativePos", () => {
  const { subRegionSideLength } = defaultDataConfig.world;

  it("measures a position in a region in steps of a tile", () => {
    expect(relativePosToSubRegionPos(0, 0)).toEqual([0, 0]);
    expect(relativePosToSubRegionPos(1.5, 3)).toEqual([
      1.5 * subRegionSideLength,
      3 * subRegionSideLength,
    ]);
  });

  it("rounds down to the sub-region position", () => {
    expect(
      relativePosToSubRegionPos(1 / subRegionSideLength + 0.01, 0)
    ).toEqual([1, 0]);
  });

  it("takes its steps from the sub-region side length, not the region's", () => {
    setDataConfig(withWorld({ regionSideLength: 3, subRegionSideLength: 4 }));

    expect(relativePosToSubRegionPos(1.5, 2)).toEqual([6, 8]);
    expect(subRegionPosToRelativePos(6, 8)).toEqual([1.5, 2]);
  });

  it("is inverted by subRegionPosToRelativePos", () => {
    expect(
      subRegionPosToRelativePos(...relativePosToSubRegionPos(2.5, 7))
    ).toEqual([2.5, 7]);
  });
});

describe("worldPosToRegionIds / regionIdsToWorldPos", () => {
  it("finds the region and the position inside it", () => {
    const [region, sub] = worldPosToRegionIds(
      defaultDataConfig.world.regionSideLength + 1.5,
      2 * defaultDataConfig.world.regionSideLength + 3
    );

    expect(region).toBe(regionPosToId(1, 2));
    expect(subRegionIdToPos(sub)).toEqual(relativePosToSubRegionPos(1.5, 3));
  });

  it("handles negative positions", () => {
    const [region, sub] = worldPosToRegionIds(
      -0.5,
      -defaultDataConfig.world.regionSideLength - 0.5
    );

    expect(region).toBe(regionPosToId(-1, -2));
    expect(subRegionIdToPos(sub)).toEqual(
      relativePosToSubRegionPos(
        defaultDataConfig.world.regionSideLength - 0.5,
        defaultDataConfig.world.regionSideLength - 0.5
      )
    );
  });

  it("is inverted by regionIdsToWorldPos", () => {
    const positions: [x: number, y: number][] = [
      [0, 0],
      [17.5, 33.25],
      [-0.5, -16.5],
      [-40.75, 21],
    ];

    for (const pos of positions) {
      expect(regionIdsToWorldPos(...worldPosToRegionIds(...pos))).toEqual(pos);
    }
  });
});

describe("encSubRegionId", () => {
  const { regionSideLength, subRegionSideLength } = defaultDataConfig.world;
  const maxId = (regionSideLength * subRegionSideLength) ** 2 - 1;

  it("accepts whole numbers up to the last step of a region", () => {
    expect(encSubRegionId.guard(0)).toBe(true);
    expect(encSubRegionId.guard(maxId)).toBe(true);
  });

  it("rejects anything else", () => {
    expect(encSubRegionId.guard(-1)).toBe(false);
    expect(encSubRegionId.guard(maxId + 1)).toBe(false);
    expect(encSubRegionId.guard(1.5)).toBe(false);
    expect(encSubRegionId.guard("1")).toBe(false);
  });

  it("is as wide as the last step of a region needs", () => {
    setDataConfig(withWorld({ regionSideLength: 2, subRegionSideLength: 2 }));
    expect(encSubRegionId.encode(subRegionPosToId(3, 3))).toHaveLength(1);

    setDataConfig(withWorld({ regionSideLength: 20, subRegionSideLength: 20 }));
    expect(encSubRegionId.encode(subRegionPosToId(399, 399))).toHaveLength(4);
  });

  it("fails when a region has more steps than four bytes count", () => {
    setDataConfig(
      withWorld({ regionSideLength: 2 ** 16 + 1, subRegionSideLength: 1 })
    );

    expect(() => encSubRegionId.guard(0)).toThrow("too many");
  });
});
