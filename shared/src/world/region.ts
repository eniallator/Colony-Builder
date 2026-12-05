import { raise, type Tagged } from "niall-utils/core";
import { positiveMod } from "niall-utils/math";

import { encWithConfig, getDataConfig } from "../config/index.ts";
import {
  encNumber,
  encTagged,
  encTransform,
  encTupleOf,
} from "../encoding/index.ts";

// Two i32 region coordinates packed into one u64: `x` in the high 32 bits, `y` in the low 32.
export type RegionId = Tagged<bigint, "RegionId">;

const I32_BITS = 32;
const U32_MAX = 2 ** 32 - 1;
const U64_LIMIT = 1n << 64n;

export const regionIdToPos = (id: RegionId): [x: number, y: number] => [
  Number(BigInt.asIntN(I32_BITS, id >> BigInt(I32_BITS))),
  Number(BigInt.asIntN(I32_BITS, id)),
];

export const regionPosToId = (x: number, y: number): RegionId =>
  ((BigInt.asUintN(I32_BITS, BigInt(x)) << BigInt(I32_BITS)) |
    BigInt.asUintN(I32_BITS, BigInt(y))) as RegionId;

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

export type SubRegionId = Tagged<number, "SubRegionId">;

// A sub-region is a step along each axis of a region, and its id counts them
// row by row, so how many fit in a region sets how wide the id is.
export const encSubRegionId = encWithConfig(({ world }) => {
  const extent = world.regionSideLength * world.subRegionSideLength;
  const maxId = extent ** 2 - 1;
  if (maxId > U32_MAX) {
    raise(new RangeError(`${extent} steps per region side is too many`));
  }
  return encTagged<SubRegionId>(encNumber("uChoose", maxId));
});

export const subRegionIdToPos = (id: SubRegionId): [x: number, y: number] => {
  const { regionSideLength, subRegionSideLength } = getDataConfig().world;
  const extent = regionSideLength * subRegionSideLength;
  return [Math.floor(id / extent), id % extent];
};

export const subRegionPosToId = (x: number, y: number): SubRegionId => {
  const { regionSideLength, subRegionSideLength } = getDataConfig().world;
  return (x * regionSideLength * subRegionSideLength + y) as SubRegionId;
};

export const subRegionPosToRelativePos = (
  subRegionX: number,
  subRegionY: number
): [relativeX: number, relativeY: number] => {
  const { subRegionSideLength } = getDataConfig().world;
  return [subRegionX / subRegionSideLength, subRegionY / subRegionSideLength];
};

export const relativePosToSubRegionPos = (
  relativeX: number,
  relativeY: number
): [subRegionX: number, subRegionY: number] => {
  const { subRegionSideLength } = getDataConfig().world;
  return [
    Math.floor(relativeX * subRegionSideLength),
    Math.floor(relativeY * subRegionSideLength),
  ];
};

export const worldPosToRegionIds = (
  worldX: number,
  worldY: number
): [RegionId, SubRegionId] => {
  const { regionSideLength } = getDataConfig().world;
  return [
    regionPosToId(...worldToRegionPos(worldX, worldY)),
    subRegionPosToId(
      ...relativePosToSubRegionPos(
        positiveMod(worldX, regionSideLength),
        positiveMod(worldY, regionSideLength)
      )
    ),
  ];
};

export const regionIdsToWorldPos = (
  reg: RegionId,
  sub: SubRegionId
): [worldX: number, worldY: number] => {
  const [regionX, regionY] = regionToWorldPos(...regionIdToPos(reg));
  const [relX, relY] = subRegionPosToRelativePos(...subRegionIdToPos(sub));
  return [regionX + relX, regionY + relY];
};
