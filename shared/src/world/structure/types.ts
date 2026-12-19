import { tuple } from "niall-utils/core";

import { encWithConfig } from "../../config/index.ts";
import {
  encExact,
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encTransform,
  encUnionOf,
  isIntegerIn,
  type BinaryEncodable,
  type EncodableType,
} from "../../encoding/index.ts";
import type { Bounds } from "../../geometry/bounds/index.ts";
import { encFacing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import { encRegionId } from "../space/region.ts";
import { encSubTileId } from "../space/sub-tile.ts";
import { cropTypes } from "./crops.ts";

export * from "./crops.ts";

export const structureRefShape = {
  regionId: encRegionId,
  subTileId: encSubTileId,
};

// Where a structure is stored.
export const encStructureRef = encObjectOf(structureRefShape);
export type StructureRef = EncodableType<typeof encStructureRef>;

// Belt lengths count sub-tile steps. A belt is at least one step long, so it
// is stored as its length minus one.
export const encConveyorLength: BinaryEncodable<number> = encWithConfig(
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

export const encConveyor = encObjectOf({
  facing: encFacing,
  length: encConveyorLength,
});
export type ConveyorData = EncodableType<typeof encConveyor>;

// A sown plant has when it is grown. A wild one has none, being grown already.
export const encPlant = encOptional(
  encObjectOf({ growthEndsAt: encNumber("f64") })
);

export const structureTypes = tuple(...cropTypes, "conveyor");
export const encStructureType = encOneOf(structureTypes);
export type StructureType = EncodableType<typeof encStructureType>;

// What each type of structure holds.
export const structureRegistry = {
  cactus: encPlant,
  tree: encPlant,
  mushroom: encPlant,
  fern: encPlant,
  conveyor: encConveyor,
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

export type Structure = StructureData & {
  // Its centre.
  worldPos: Pos;
  bounds: Bounds;
};
