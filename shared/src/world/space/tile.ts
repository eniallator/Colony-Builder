import { unsafeTag, type Tagged } from "niall-utils/core";

import { getDataConfig } from "../../config/index.ts";
import type { Pos } from "../../geometry/index.ts";
import { I32_BITS, packPos, unpackPos } from "./pack.ts";

export type TileKey = Tagged<bigint, "TileKey">;

/** A position counted in whole tiles. */
export type TilePos = Tagged<Pos, "TilePos">;
export const unsafeTilePos = unsafeTag<TilePos>();

// A tile coordinate needs the bits of a region's, and those of its side.
const tileBits = (): number =>
  I32_BITS + Math.ceil(Math.log2(getDataConfig().world.regionSideLength));

export const tileKeyToPos = (key: TileKey): TilePos =>
  unsafeTilePos(unpackPos(key, tileBits()));

/** A key for the tile at whole world coordinates. */
export const tilePosToKey = ([x, y]: TilePos): TileKey =>
  packPos(x, y, tileBits()) as TileKey;
