import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../../config/index.ts";
import { FACINGS } from "../../geometry/facing.ts";
import { subTilePosToId, unsafeSubTilePos } from "../space/sub-tile.ts";
import {
  encConduitLength,
  encRegionStructures,
  encStructuresOp,
  type RegionStructures,
  type StructuresOp,
} from "./types.ts";

describe("encConduitLength", () => {
  const longest = defaultWorldConfig.world.regionSideLength ** 2;

  it("accepts whole numbers of steps up to a region's side in tiles", () => {
    expect(encConduitLength.guard(1)).toBe(true);
    expect(encConduitLength.guard(longest)).toBe(true);
  });

  it("rejects zero, fractions, and anything past a region", () => {
    expect(encConduitLength.guard(0)).toBe(false);
    expect(encConduitLength.guard(1.5)).toBe(false);
    expect(encConduitLength.guard(longest + 1)).toBe(false);
  });

  it("round-trips", () => {
    expect(encConduitLength.decode(encConduitLength.encode(longest))).toBe(
      longest
    );
  });
});

describe("encStructuresOp", () => {
  const sub = subTilePosToId(unsafeSubTilePos([1, 2]));
  const structures: RegionStructures = new Map([[sub, { type: "tree" }]]);

  it.each<StructuresOp>([
    { type: "create", structures },
    { type: "update", set: structures, unset: new Set([sub]) },
  ])("round-trips $type structures", op => {
    expect(encStructuresOp.decode(encStructuresOp.encode(op))).toEqual(op);
  });
});

describe("encRegionStructures", () => {
  it("round-trips the structures of a region", () => {
    const [facing] = FACINGS;
    const structures: RegionStructures = new Map([
      [subTilePosToId(unsafeSubTilePos([1, 2])), { type: "tree" }],
      [subTilePosToId(unsafeSubTilePos([200, 9])), { type: "cactus" }],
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
        new Map([[subTilePosToId(unsafeSubTilePos([0, 0])), { type: "rock" }]])
      )
    ).toBe(false);
  });
});
