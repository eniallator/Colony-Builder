import {
  encComponents,
  encEntityId,
  encFixedArrayOf,
  encMapOf,
  encObjectOf,
  encOptional,
  encRegionStructures,
  encRegionTiles,
  I32_BITS,
  idxToPos,
  packPos,
  regionIdToPos,
  regionPosToId,
  unpackPos,
  unsafeRegionPos,
  type EncodableType,
  type Pos,
  type RegionId,
  type RegionPos,
} from "@colony-builder/shared";
import { unsafeTag, type Tagged } from "niall-utils/core";
import { vector } from "vectyped/functional";

export const bundleSideLength = 16;

export type BundleId = Tagged<bigint, "BundleId">;
export type BundlePos = Tagged<Pos, "BundlePos">;
export const unsafeBundlePos = unsafeTag<BundlePos>();

export const bundlePosToId = (pos: BundlePos) =>
  packPos(pos, I32_BITS) as BundleId;
export const bundleIdToPos = (id: BundleId) =>
  unsafeBundlePos(unpackPos(id, I32_BITS));

export const regionToBundlePos = (pos: RegionPos): BundlePos =>
  unsafeBundlePos(vector.floor(vector.divide(pos, bundleSideLength)));
export const bundleToRegionPos = (pos: BundlePos): RegionPos =>
  unsafeRegionPos(vector.floor(vector.multiply(pos, bundleSideLength)));

export const regionBundleId = (id: RegionId): BundleId =>
  bundlePosToId(regionToBundlePos(regionIdToPos(id)));

// The regions of a bundle, in the order they are saved in.
export const bundleRegionIds = (id: BundleId): RegionId[] => {
  const origin = bundleToRegionPos(bundleIdToPos(id));
  return Array.from({ length: bundleSideLength ** 2 }, (_, idx) =>
    regionPosToId(
      unsafeRegionPos(vector.add(origin, idxToPos(idx, bundleSideLength)))
    )
  );
};

export const bundlePath = (id: BundleId): string => `bundle/${id}.data`;

export const encRegionSave = encObjectOf({
  tiles: encRegionTiles,
  structures: encRegionStructures,
  entities: encMapOf(encEntityId, encComponents),
});

export const encBundleSave = encFixedArrayOf(
  encOptional(encRegionSave),
  bundleSideLength ** 2
);
export type BundleSave = EncodableType<typeof encBundleSave>;
