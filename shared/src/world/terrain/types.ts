import { tuple, type Tagged } from "niall-utils/core";

import type { EncodableType } from "../../encoding/index.ts";
import type { encRegionTiles } from "./encodables.ts";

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
);
export type Tile = (typeof tiles)[number];

export const biomes = tuple(
  "plains",
  "desert",
  "swamp",
  "jungle",
  "tundra",
  "ember_basin",
  "red_mesa"
);
export type Biome = (typeof biomes)[number];
export type TileId = Tagged<number, "TileId">;

export const tileToId = (tile: Tile): TileId => tiles.indexOf(tile) as TileId;
export const idToTile = (id: TileId): Tile => tiles[id] as Tile;

export type RegionTiles = EncodableType<typeof encRegionTiles>;
