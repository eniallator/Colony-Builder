import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../../config/index.ts";
import type { Pos } from "../../geometry/pos.ts";
import { tileKeyToPos, tilePosToKey, unsafeTilePos } from "./tile.ts";

describe("tilePosToKey / tileKeyToPos", () => {
  // The first and last tile of the furthest regions each way.
  const side = defaultWorldConfig.world.regionSideLength;
  const min = -(2 ** 31) * side;
  const max = 2 ** 31 * side - 1;

  it("round-trips tiles", () => {
    const positions: Pos[] = [
      [0, 0],
      [-3, 7],
      [min, max],
      [max, min],
    ];

    for (const pos of positions) {
      expect(tileKeyToPos(tilePosToKey(unsafeTilePos(pos)))).toEqual(pos);
    }
  });

  it("tells apart tiles which share their low 32 bits", () => {
    expect(tilePosToKey(unsafeTilePos([2 ** 32, 0]))).not.toBe(
      tilePosToKey(unsafeTilePos([0, 0]))
    );
  });
});
