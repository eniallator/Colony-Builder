import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { FACINGS } from "../../geometry/facing.ts";
import { subTilePosToId, unsafeSubTilePos } from "../space/sub-tile.ts";
import {
  encConveyorLength,
  encRegionStructures,
  type RegionStructures,
} from "./types.ts";

describe("encConveyorLength", () => {
  const longest = defaultDataConfig.world.regionSideLength ** 2;

  it("accepts whole numbers of steps up to a region's side in tiles", () => {
    expect(encConveyorLength.guard(1)).toBe(true);
    expect(encConveyorLength.guard(longest)).toBe(true);
  });

  it("rejects zero, fractions, and anything past a region", () => {
    expect(encConveyorLength.guard(0)).toBe(false);
    expect(encConveyorLength.guard(1.5)).toBe(false);
    expect(encConveyorLength.guard(longest + 1)).toBe(false);
  });

  it("round-trips", () => {
    expect(encConveyorLength.decode(encConveyorLength.encode(longest))).toBe(
      longest
    );
  });
});

describe("encRegionStructures", () => {
  it("round-trips the structures of a region", () => {
    const [facing] = FACINGS;
    const structures: RegionStructures = new Map([
      [
        subTilePosToId(unsafeSubTilePos([1, 2])),
        { type: "tree", data: undefined },
      ],
      [
        subTilePosToId(unsafeSubTilePos([200, 9])),
        { type: "cactus", data: undefined },
      ],
      [
        subTilePosToId(unsafeSubTilePos([7, 7])),
        { type: "conveyor", data: { facing, length: 3 } },
      ],
    ]);

    expect(
      encRegionStructures.decode(encRegionStructures.encode(structures))
    ).toEqual(structures);
  });

  it("round-trips a region with none", () => {
    expect(
      encRegionStructures.decode(encRegionStructures.encode(new Map()))
    ).toEqual(new Map());
  });

  it("rejects a structure that is not in the registry", () => {
    expect(
      encRegionStructures.guard(
        new Map([
          [
            subTilePosToId(unsafeSubTilePos([0, 0])),
            { type: "rock", data: undefined },
          ],
        ])
      )
    ).toBe(false);
  });
});
