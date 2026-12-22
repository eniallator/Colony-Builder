import { tuple, type Tagged } from "niall-utils/core";

import { encWithConfig } from "../../config/index.ts";
import {
  encFixedArrayOf,
  encNumber,
  encTagged,
  type EncodableType,
} from "../../encoding/index.ts";

export const tiles = tuple(
  "grass",
  "marsh",
  "moss",
  "water",
  "sand",
  "stone",
  "iron_deposit",
  "copper_deposit",
  "snow",
  "ice",
  "basalt",
  "red_clay",
  "lava",
  "sulfur_pool",
  "oil"
) satisfies string[];
export type Tile = (typeof tiles)[number];

export const biomes = tuple(
  "plains",
  "desert",
  "swamp",
  "jungle",
  "tundra",
  "ember_basin",
  "red_mesa"
) satisfies string[];
export type Biome = (typeof biomes)[number];
export type TileId = Tagged<number, "TileId">;

export const encTileId = encTagged<TileId>(
  encNumber("uChoose", tiles.length - 1)
);

export const tileToId = (tile: Tile): TileId => tiles.indexOf(tile) as TileId;
export const idToTile = (id: TileId): Tile => tiles[id] as Tile;

export const encRegionTiles = encWithConfig(({ world }) =>
  encFixedArrayOf(encTileId, world.regionSideLength ** 2)
);
export type RegionTiles = EncodableType<typeof encRegionTiles>;
