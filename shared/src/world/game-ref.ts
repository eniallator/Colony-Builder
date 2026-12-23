import {
  encExact,
  encObjectOf,
  encUnionOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encPortSpot } from "../process/types.ts";
import { encEntityId } from "./entity/id.ts";
import { encRegionId } from "./space/region.ts";
import { encSubTileId } from "./space/sub-tile.ts";
import { encTilePos } from "./space/tile.ts";

// A tile of the terrain.
export const encTileRef = encObjectOf({
  domain: encExact("tile"),
  pos: encTilePos,
});
export type TileRef = EncodableType<typeof encTileRef>;

// Where a structure is stored.
export const encStructureRef = encObjectOf({
  domain: encExact("structure"),
  regionId: encRegionId,
  subTileId: encSubTileId,
});
export type StructureRef = EncodableType<typeof encStructureRef>;

export const encEntityRef = encObjectOf({
  domain: encExact("entity"),
  id: encEntityId,
});
export type EntityRef = EncodableType<typeof encEntityRef>;

// A port of a building.
export const encPortRef = encObjectOf({
  domain: encExact("port"),
  id: encEntityId,
  spot: encPortSpot,
});
export type PortRef = EncodableType<typeof encPortRef>;

// Anything in the game world.
export const encGameRef = encUnionOf(
  encTileRef,
  encStructureRef,
  encEntityRef,
  encPortRef
);
export type GameRef = EncodableType<typeof encGameRef>;
