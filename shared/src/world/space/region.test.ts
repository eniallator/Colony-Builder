import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../../config/index.ts";
import {
  encRegionId,
  regionIdsToWorldPos,
  regionIdToPos,
  regionPosToId,
  regionsAround,
  regionToWorldPos,
  unsafeRegionPos,
  worldPosToRegionIds,
  worldToRegionPos,
  type RegionId,
} from "./region.ts";
import { relativePosToSubTilePos, subTileIdToPos } from "./sub-tile.ts";

describe("regionPosToId / regionIdToPos", () => {
  it("packs x into the high 32 bits and y into the low 32 bits", () => {
    expect(regionPosToId(unsafeRegionPos([0, 0]))).toBe(0n);
    expect(regionPosToId(unsafeRegionPos([1, 2]))).toBe((1n << 32n) | 2n);
    expect(regionPosToId(unsafeRegionPos([-3, 7]))).toBe(
      (0xfffffffdn << 32n) | 7n
    );
  });

  it("unpacks an id back into numbers", () => {
    const id = ((0xfffffffdn << 32n) | 7n) as RegionId;

    expect(regionIdToPos(id)).toEqual([-3, 7]);
  });

  it("round-trips the full i32 range", () => {
    const min = -(2 ** 31);
    const max = 2 ** 31 - 1;

    expect(regionIdToPos(regionPosToId(unsafeRegionPos([min, max])))).toEqual([
      min,
      max,
    ]);
    expect(regionIdToPos(regionPosToId(unsafeRegionPos([max, min])))).toEqual([
      max,
      min,
    ]);
  });
});

describe("worldToRegionPos", () => {
  it("maps every position in a region to that region", () => {
    expect(worldToRegionPos([0, 0])).toEqual([0, 0]);
    expect(
      worldToRegionPos([defaultWorldConfig.world.regionSideLength - 0.5, 1])
    ).toEqual([0, 0]);
    expect(
      worldToRegionPos([
        defaultWorldConfig.world.regionSideLength,
        2 * defaultWorldConfig.world.regionSideLength,
      ])
    ).toEqual([1, 2]);
  });

  it("rounds towards negative infinity", () => {
    expect(
      worldToRegionPos([-0.5, -defaultWorldConfig.world.regionSideLength])
    ).toEqual([-1, -1]);
    expect(
      worldToRegionPos([-defaultWorldConfig.world.regionSideLength - 0.5, 0])
    ).toEqual([-2, 0]);
  });
});

describe("regionsAround", () => {
  it("lists the square of regions", () => {
    const positions = regionsAround(unsafeRegionPos([0, 0]), 2).map(
      regionIdToPos
    );

    expect(positions).toHaveLength(4);
    expect(positions).toEqual(
      expect.arrayContaining([
        [-1, -1],
        [-1, 0],
        [0, -1],
        [0, 0],
      ])
    );
  });

  it("is centred on the given region", () => {
    const ids = regionsAround(unsafeRegionPos([3, -2]), 4);

    expect(ids).toHaveLength(16);
    expect(ids[0]).toBe(regionPosToId(unsafeRegionPos([1, -4])));
    expect(ids.at(-1)).toBe(regionPosToId(unsafeRegionPos([4, -1])));
  });

  it("is empty for a side length of zero", () => {
    expect(regionsAround(unsafeRegionPos([0, 0]), 0)).toEqual([]);
  });
});

describe("regionToWorldPos", () => {
  it("gives the world position of a region's corner", () => {
    expect(regionToWorldPos(unsafeRegionPos([0, 0]))).toEqual([0, 0]);
    expect(regionToWorldPos(unsafeRegionPos([2, -1]))).toEqual([
      2 * defaultWorldConfig.world.regionSideLength,
      -defaultWorldConfig.world.regionSideLength,
    ]);
  });

  it("is inverted by worldToRegionPos", () => {
    expect(
      worldToRegionPos(regionToWorldPos(unsafeRegionPos([-3, 5])))
    ).toEqual([-3, 5]);
  });
});

describe("encRegionId", () => {
  it("accepts a u64 bigint", () => {
    expect(encRegionId.guard(0n)).toBe(true);
    expect(encRegionId.guard(regionPosToId(unsafeRegionPos([3, -4])))).toBe(
      true
    );
    expect(encRegionId.guard(2n ** 64n - 1n)).toBe(true);
  });

  it("rejects values that are not a u64 bigint", () => {
    expect(encRegionId.guard(0)).toBe(false);
    expect(encRegionId.guard("0,0")).toBe(false);
    expect(encRegionId.guard(-1n)).toBe(false);
    expect(encRegionId.guard(2n ** 64n)).toBe(false);
  });

  it("encodes as two little-endian i32s", () => {
    expect(encRegionId.encode(regionPosToId(unsafeRegionPos([1, -2])))).toEqual(
      Uint8Array.of(1, 0, 0, 0, 0xfe, 0xff, 0xff, 0xff)
    );
  });

  it("round-trips", () => {
    const id = regionPosToId(unsafeRegionPos([-7e4, 123456]));

    expect(encRegionId.decode(encRegionId.encode(id))).toBe(id);
  });

  it("returns undefined for truncated bytes", () => {
    expect(encRegionId.decode(Uint8Array.of(1, 0, 0, 0))).toBeUndefined();
  });
});

describe("worldPosToRegionIds / regionIdsToWorldPos", () => {
  it("finds the region and the position inside it", () => {
    const [region, sub] = worldPosToRegionIds([
      defaultWorldConfig.world.regionSideLength + 1.5,
      2 * defaultWorldConfig.world.regionSideLength + 3,
    ]);

    expect(region).toBe(regionPosToId(unsafeRegionPos([1, 2])));
    expect(subTileIdToPos(sub)).toEqual(relativePosToSubTilePos([1.5, 3]));
  });

  it("handles negative positions", () => {
    const [region, sub] = worldPosToRegionIds([
      -0.5,
      -defaultWorldConfig.world.regionSideLength - 0.5,
    ]);

    expect(region).toBe(regionPosToId(unsafeRegionPos([-1, -2])));
    expect(subTileIdToPos(sub)).toEqual(
      relativePosToSubTilePos([
        defaultWorldConfig.world.regionSideLength - 0.5,
        defaultWorldConfig.world.regionSideLength - 0.5,
      ])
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
      expect(regionIdsToWorldPos(...worldPosToRegionIds(pos))).toEqual(pos);
    }
  });
});
