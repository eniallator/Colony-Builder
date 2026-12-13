import { raise, type Tagged } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { encWithConfig, getDataConfig } from "../../config/index.ts";
import { encNumber, encTagged } from "../../encoding/index.ts";

const U32_MAX = 2 ** 32 - 1;

export type SubTileId = Tagged<number, "SubTileId">;

// A sub-tile is one of the steps a tile is divided into along each axis, and
// its id counts them across a region row by row, so how many fit in a region
// sets how wide the id is.
export const encSubTileId = encWithConfig(({ world }) => {
  const extent = world.regionSideLength * world.subTileSideLength;
  const maxId = extent ** 2 - 1;
  if (maxId > U32_MAX) {
    raise(new RangeError(`${extent} steps per region side is too many`));
  }
  return encTagged<SubTileId>(encNumber("uChoose", maxId));
});

export const subTileIdToPos = (id: SubTileId): [x: number, y: number] => {
  const { regionSideLength, subTileSideLength } = getDataConfig().world;
  const extent = regionSideLength * subTileSideLength;
  return [Math.floor(id / extent), id % extent];
};

export const subTilePosToId = (x: number, y: number): SubTileId => {
  const { regionSideLength, subTileSideLength } = getDataConfig().world;
  return (x * regionSideLength * subTileSideLength + y) as SubTileId;
};

export const subTilePosToRelativePos = (
  subTileX: number,
  subTileY: number
): [relativeX: number, relativeY: number] =>
  pipe(
    [subTileX, subTileY],
    vector.divide(getDataConfig().world.subTileSideLength)
  );

export const relativePosToSubTilePos = (
  relativeX: number,
  relativeY: number
): [subTileX: number, subTileY: number] =>
  pipe(
    [relativeX, relativeY],
    vector.multiply(getDataConfig().world.subTileSideLength),
    vector.floor
  );
