import { tuple } from "niall-utils/core";

import { encWithConfig } from "../../config/index.ts";
import {
  encExact,
  encFloat,
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encSetOf,
  encTransform,
  encUnionOf,
  isIntegerIn,
  type BinaryEncodable,
  type EncodableType,
} from "../../encoding/index.ts";
import type { Bounds } from "../../geometry/bounds/index.ts";
import { encFacing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import { encSubTileId } from "../space/sub-tile.ts";
import { growingTypes } from "./growing.ts";

export * from "./growing.ts";

// Belt lengths count sub-tile steps. A belt is at least one step long, so it
// is stored as its length minus one.
export const encConduitLength: BinaryEncodable<number> = encWithConfig(
  ({ world }) => {
    const maxLength = world.regionSideLength * world.subTileSideLength;
    return encTransform(
      encNumber("uChoose", maxLength - 1),
      isIntegerIn(1, maxLength),
      stored => stored + 1,
      length => length - 1
    );
  }
);

export const encConduit = encObjectOf({
  facing: encFacing,
  length: encConduitLength,
});
export type ConduitData = EncodableType<typeof encConduit>;

// One still growing has when it is grown. A wild one has none, being grown already.
export const encPlant = encOptional(encObjectOf({ growthEndsAt: encFloat }));

export const encPump = encObjectOf({ facing: encFacing });

// The structures which are laid in runs.
export const conduitTypes = tuple("conveyor", "pipe");
export const encConduitType = encOneOf(conduitTypes);
export type ConduitType = EncodableType<typeof encConduitType>;

export const structureTypes = tuple(
  ...growingTypes,
  "bones",
  "dry_scrub",
  ...conduitTypes,
  "pump"
);
export const encStructureType = encOneOf(structureTypes);
export type StructureType = EncodableType<typeof encStructureType>;

// What each type of structure holds.
export const structureRegistry = {
  cactus: encPlant,
  tree: encPlant,
  mushroom: encPlant,
  fern: encPlant,
  spruce: encPlant,
  ice_crystal: encPlant,
  obsidian: encPlant,
  sulfur_crystal: encPlant,
  bones: encPlant,
  dry_scrub: encPlant,
  conveyor: encConduit,
  pipe: encConduit,
  pump: encPump,
} as const satisfies Record<StructureType, BinaryEncodable>;

type StructureRegistry = typeof structureRegistry;
export type StructureTypeData<T extends keyof StructureRegistry> =
  EncodableType<StructureRegistry[T]>;

const encStructureOf = <const T extends StructureType>(type: T) =>
  encObjectOf({ type: encExact(type), data: structureRegistry[type] });

export type StructureOf<T extends StructureType> = T extends StructureType
  ? // no-named-type: nothing exported names the structure of one type, which is what encStructureOf gives.
    EncodableType<ReturnType<typeof encStructureOf<T>>>
  : never;

export const encStructureData = encUnionOf<StructureOf<StructureType>[]>(
  ...(structureTypes.map(encStructureOf) as unknown as BinaryEncodable<
    StructureOf<StructureType>
  >[])
);
export type StructureData = EncodableType<typeof encStructureData>;

export const encRegionStructures = encMapOf(encSubTileId, encStructureData);
export type RegionStructures = EncodableType<typeof encRegionStructures>;

export const encStructuresCreate = encObjectOf({
  type: encExact("create"),
  structures: encRegionStructures,
});
export type StructuresCreate = EncodableType<typeof encStructuresCreate>;

const encStructuresUpdate = encObjectOf({
  type: encExact("update"),
  set: encRegionStructures,
  unset: encSetOf(encSubTileId),
});
export type StructuresUpdate = EncodableType<typeof encStructuresUpdate>;

// A region's structures as a whole, or only what changed in them.
export const encStructuresOp = encUnionOf(
  encStructuresCreate,
  encStructuresUpdate
);
export type StructuresOp = EncodableType<typeof encStructuresOp>;

export type Structure = StructureData & {
  // Its centre.
  worldPos: Pos;
  bounds: Bounds;
};
