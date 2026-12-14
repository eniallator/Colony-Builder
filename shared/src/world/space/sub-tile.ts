import { raise, unsafeTag, type Tagged } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { encWithConfig, getDataConfig } from "../../config/index.ts";
import { encNumber, encTagged } from "../../encoding/index.ts";
import { idxToPos, posToIdx, type Pos } from "../../geometry/index.ts";

const U32_MAX = 2 ** 32 - 1;

export type SubTileId = Tagged<number, "SubTileId">;

/** A position counted in sub-tiles. */
export type SubTilePos = Tagged<Pos, "SubTilePos">;
export const unsafeSubTilePos = unsafeTag<SubTilePos>();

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

export const subTileIdToPos = (id: SubTileId): SubTilePos => {
  const { regionSideLength, subTileSideLength } = getDataConfig().world;
  const extent = regionSideLength * subTileSideLength;
  return unsafeSubTilePos(idxToPos(id, extent));
};

export const subTilePosToId = (pos: SubTilePos): SubTileId => {
  const { regionSideLength, subTileSideLength } = getDataConfig().world;
  return posToIdx(pos, regionSideLength * subTileSideLength) as SubTileId;
};

export const subTilePosToRelativePos = (pos: SubTilePos): Pos =>
  vector.divide(pos, getDataConfig().world.subTileSideLength);

export const relativePosToSubTilePos = (pos: Pos): SubTilePos =>
  pipe(
    pos,
    vector.multiply(getDataConfig().world.subTileSideLength),
    vector.floor,
    unsafeSubTilePos
  );
