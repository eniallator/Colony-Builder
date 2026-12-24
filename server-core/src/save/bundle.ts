import {
  encComponents,
  encEntityId,
  encFixedArrayOf,
  encMapOf,
  encNumber,
  encObjectOf,
  encOptional,
  encRegionStructures,
  encRegionTiles,
  encTransform,
  encTupleOf,
  I32_BITS,
  packPos,
  unpackPos,
  unsafeRegionPos,
  type Pos,
  type RegionPos,
} from "@colony-builder/shared";
import { unsafeTag, type Tagged } from "niall-utils/core";
import { vector } from "vectyped/functional";

const U64_LIMIT = 1n << 64n;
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

export const encBundleId = encTransform(
  encTupleOf(encNumber("i32"), encNumber("i32")),
  (value): value is BundleId =>
    typeof value === "bigint" && value >= 0n && value < U64_LIMIT,
  pos => bundlePosToId(unsafeBundlePos(pos)),
  id => unpackPos(id, I32_BITS)
);

export const encRegionSave = encObjectOf({
  tiles: encRegionTiles,
  structures: encRegionStructures,
  entities: encMapOf(encEntityId, encComponents),
});

export const encBundleSave = encFixedArrayOf(
  encOptional(encRegionSave),
  bundleSideLength ** 2
);
