import type { Tagged } from "niall-utils/core";
import { positiveMod } from "niall-utils/math";

import { getDataConfig } from "../../config/index.ts";
import { encNumber, encTransform, encTupleOf } from "../../encoding/index.ts";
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

const U64_LIMIT = 1n << 64n;

export const regionIdToPos = (id: RegionId): [x: number, y: number] =>
  unpackPos(id, I32_BITS);

export const regionPosToId = (x: number, y: number): RegionId =>
  packPos(x, y, I32_BITS) as RegionId;

export const encRegionId = encTransform(
  encTupleOf(encNumber("i32"), encNumber("i32")),
  (value): value is RegionId =>
    typeof value === "bigint" && value >= 0n && value < U64_LIMIT,
  ([x, y]) => regionPosToId(x, y),
  regionIdToPos
);

export const worldToRegionPos = (
  worldX: number,
  worldY: number
): [regionX: number, regionY: number] => {
  const { regionSideLength } = getDataConfig().world;
  return [
    Math.floor(worldX / regionSideLength),
    Math.floor(worldY / regionSideLength),
  ];
};

export const regionToWorldPos = (
  regionX: number,
  regionY: number
): [worldX: number, worldY: number] => {
  const { regionSideLength } = getDataConfig().world;
  return [regionX * regionSideLength, regionY * regionSideLength];
};

export const regionsAround = (
  centerX: number,
  centerY: number,
  sideLength: number
): RegionId[] =>
  Array.from({ length: sideLength ** 2 }, (_, i) =>
    regionPosToId(
      Math.floor(centerX - sideLength / 2 + Math.floor(i / sideLength)),
      Math.floor(centerY - sideLength / 2 + (i % sideLength))
    )
  );

export const worldPosToRegionIds = (
  worldX: number,
  worldY: number
): [RegionId, SubTileId] => {
  const { regionSideLength } = getDataConfig().world;
  return [
    regionPosToId(...worldToRegionPos(worldX, worldY)),
    subTilePosToId(
      ...relativePosToSubTilePos(
        positiveMod(worldX, regionSideLength),
        positiveMod(worldY, regionSideLength)
      )
    ),
  ];
};

export const regionIdsToWorldPos = (
  reg: RegionId,
  sub: SubTileId
): [worldX: number, worldY: number] => {
  const [regionX, regionY] = regionToWorldPos(...regionIdToPos(reg));
  const [relX, relY] = subTilePosToRelativePos(...subTileIdToPos(sub));
  return [regionX + relX, regionY + relY];
};
