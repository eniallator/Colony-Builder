import { encWithConfig } from "../../config/index.ts";
import { encFixedArrayOf, encNumber, encTagged } from "../../encoding/index.ts";
import { tiles, type TileId } from "./types.ts";

export const encTileId = encTagged<TileId>(
  encNumber("uChoose", tiles.length - 1)
);

export const encRegionTiles = encWithConfig(({ world }) =>
  encFixedArrayOf(encTileId, world.regionSideLength ** 2)
);
