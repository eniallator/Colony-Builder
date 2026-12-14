import type { ReadonlyNonEmptyArray } from "niall-utils/core";

import { encWithConfig } from "../../config/index.ts";
import {
  encExact,
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encTransform,
  encUndefined,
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

export const structureRefShape = {
  regionId: encRegionId,
  subTileId: encSubTileId,
};

/** Where a structure is stored. */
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

export const structureRegistry = {
  cactus: encUndefined,
  tree: encUndefined,
  mushroom: encUndefined,
  fern: encUndefined,
  conveyor: encConveyor,
} as const satisfies Record<string, BinaryEncodable>;

type StructureRegistry = typeof structureRegistry;
export type StructureTypeData<T extends keyof StructureRegistry> =
  EncodableType<StructureRegistry[T]>;

type RegistryStructureType = keyof typeof structureRegistry;

export const structureTypes = Object.keys(
  structureRegistry
) as unknown as ReadonlyNonEmptyArray<RegistryStructureType>;

export const encStructureType = encOneOf(structureTypes);
export type StructureType = EncodableType<typeof encStructureType>;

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
  /** Its centre. */
  worldPos: Pos;
  bounds: Bounds;
};
