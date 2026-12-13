import { unsafeTag, type Tagged } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getDataConfig } from "../../config/index.ts";
import { encNumber, encTransform, encTupleOf } from "../../encoding/index.ts";
import type { Pos } from "../../geometry/index.ts";
import { I32_BITS, packPos, unpackPos } from "./pack.ts";
import {
  relativePosToSubTilePos,
  subTileIdToPos,
  subTilePosToId,
  subTilePosToRelativePos,
  type SubTileId,
} from "./sub-tile.ts";

// Two i32 region coordinates packed into one u64: `x` in the high 32 bits, `y` in the low 32.
export type RegionId = Tagged<bigint, "RegionId">;

/** A position counted in regions. */
export type RegionPos = Tagged<Pos, "RegionPos">;
export const unsafeRegionPos = unsafeTag<RegionPos>();

const U64_LIMIT = 1n << 64n;

export const regionIdToPos = (id: RegionId): RegionPos =>
  unsafeRegionPos(unpackPos(id, I32_BITS));

export const regionPosToId = ([x, y]: RegionPos): RegionId =>
  packPos(x, y, I32_BITS) as RegionId;

export const encRegionId = encTransform(
  encTupleOf(encNumber("i32"), encNumber("i32")),
  (value): value is RegionId =>
    typeof value === "bigint" && value >= 0n && value < U64_LIMIT,
  pos => regionPosToId(unsafeRegionPos(pos)),
  id => unpackPos(id, I32_BITS)
);

export const worldToRegionPos = (pos: Pos): RegionPos =>
  pipe(
    pos,
    vector.divide(getDataConfig().world.regionSideLength),
    vector.floor,
    unsafeRegionPos
  );

export const regionToWorldPos = (pos: RegionPos): Pos =>
  vector.multiply(pos, getDataConfig().world.regionSideLength);

export const regionsAround = (
  center: RegionPos,
  sideLength: number
): RegionId[] =>
  Array.from({ length: sideLength ** 2 }, (_, i) =>
    regionPosToId(
      pipe(
        center,
        vector.sub(sideLength / 2),
        vector.add([Math.floor(i / sideLength), i % sideLength]),
        vector.floor
      )
    )
  );

export const worldPosToRegionIds = (pos: Pos): [RegionId, SubTileId] => [
  regionPosToId(worldToRegionPos(pos)),
  pipe(
    pos,
    vector.positiveMod(getDataConfig().world.regionSideLength),
    relativePosToSubTilePos,
    subTilePosToId
  ),
];

export const regionIdsToWorldPos = (reg: RegionId, sub: SubTileId): Pos =>
  vector.add(
    regionToWorldPos(regionIdToPos(reg)),
    subTilePosToRelativePos(subTileIdToPos(sub))
  );
