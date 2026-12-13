import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { tileKeyToPos, tilePosToKey, unsafeTilePos } from "./tile.ts";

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
    expect(tileKeyToPos(tilePosToKey(unsafeTilePos([x, y])))).toEqual([x, y]);
  });

  it("tells apart tiles which share their low 32 bits", () => {
    expect(tilePosToKey(unsafeTilePos([2 ** 32, 0]))).not.toBe(
      tilePosToKey(unsafeTilePos([0, 0]))
    );
  });
});
