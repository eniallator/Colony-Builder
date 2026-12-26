import { unsafeTag, type Tagged } from "niall-utils/core";
import { vector } from "vectyped/functional";

import { getWorldConfig } from "../../config/index.ts";
import { encNumber, encTagged, encTupleOf } from "../../encoding/index.ts";
import type { Pos } from "../../geometry/index.ts";
import { I32_BITS, packPos, unpackPos } from "./pack.ts";

export type TileKey = Tagged<bigint, "TileKey">;

// A position counted in whole tiles.
export type TilePos = Tagged<Pos, "TilePos">;
export const unsafeTilePos = unsafeTag<TilePos>();
export const encTilePos = encTagged<TilePos>(
  encTupleOf(encNumber("i32"), encNumber("i32"))
);

// A tile coordinate needs the bits of a region's, and those of its side.
const tileBits = (): number =>
  I32_BITS + Math.ceil(Math.log2(getWorldConfig().world.regionSideLength));

export const tileKeyToPos = (key: TileKey): TilePos =>
  unsafeTilePos(unpackPos(key, tileBits()));

export const worldToTilePos = (world: Pos): TilePos =>
  unsafeTilePos(vector.floor(world));

// A key for the tile at whole world coordinates.
export const tilePosToKey = (pos: TilePos): TileKey =>
  packPos(pos, tileBits()) as TileKey;
