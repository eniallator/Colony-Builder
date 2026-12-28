import {
  encMapOf,
  encObjectOf,
  encOptional,
  type EncodableType,
} from "../encoding/binary/encodable.ts";
import {
  encEntityId,
  encEntityOp,
  type EntityId,
  type EntityUpdate,
} from "./entity/types.ts";
import { encRegionId, type RegionId } from "./space/region.ts";
import {
  encStructuresOp,
  type RegionStructures,
  type StructuresUpdate,
} from "./structure/types.ts";
import { encRegionTiles } from "./terrain/encodables.ts";
import type { RegionTiles } from "./terrain/types.ts";

export type WorldGenerator = (regionId: RegionId) => {
  tiles: RegionTiles;
  structures: RegionStructures;
};

// A region's layers, where one left out has not changed.
export const regionSnapshot = encObjectOf({
  tiles: encOptional(encRegionTiles),
  structures: encOptional(encStructuresOp),
  entities: encOptional(encMapOf(encEntityId, encEntityOp)),
});
export type RegionSnapshot = EncodableType<typeof regionSnapshot>;

export const encWorldSnapshot = encMapOf(encRegionId, regionSnapshot);
export type WorldSnapshot = EncodableType<typeof encWorldSnapshot>;

// What has changed since the last flush, with the region each changed entity
// was filed under beforehand.
export interface WorldChanges {
  structures: Map<RegionId, StructuresUpdate>;
  entities: Map<EntityId, EntityUpdate>;
  previous: Map<EntityId, RegionId>;
}
