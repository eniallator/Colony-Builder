import {
  defaultWorldConfig,
  regionPosToId,
  setWorldConfig,
  unsafeRegionPos,
} from "@colony-builder/shared";
import { beforeAll, describe, expect, it } from "vitest";

import {
  bundleIdToPos,
  bundlePath,
  bundlePosToId,
  bundleRegionIds,
  bundleSideLength,
  bundleToRegionPos,
  encBundleSave,
  regionBundleId,
  regionToBundlePos,
  unsafeBundlePos,
} from "./bundle.ts";

beforeAll(() => {
  setWorldConfig(defaultWorldConfig);
});

const positions = [
  unsafeBundlePos([0, 0]),
  unsafeBundlePos([2, -3]),
  unsafeBundlePos([-1, 5]),
];

describe("bundle positions", () => {
  it.each(positions)("round-trips %j through its id", (...pos) => {
    const bundle = unsafeBundlePos(pos);

    expect(bundleIdToPos(bundlePosToId(bundle))).toEqual(bundle);
  });

  it("covers a square of regions from its corner", () => {
    const last = bundleSideLength - 1;

    expect(regionToBundlePos(unsafeRegionPos([0, last]))).toEqual([0, 0]);
    expect(regionToBundlePos(unsafeRegionPos([-1, bundleSideLength]))).toEqual([
      -1, 1,
    ]);
    expect(bundleToRegionPos(unsafeBundlePos([-1, 1]))).toEqual([
      -bundleSideLength,
      bundleSideLength,
    ]);
  });
});

describe("bundleRegionIds", () => {
  it.each(positions)("holds every region of the bundle at %j", (...pos) => {
    const id = bundlePosToId(unsafeBundlePos(pos));

    const regions = bundleRegionIds(id);

    expect(new Set(regions).size).toBe(bundleSideLength ** 2);
    expect(new Set(regions.map(regionBundleId))).toEqual(new Set([id]));
  });

  it("counts along each row from the corner", () => {
    const regions = bundleRegionIds(bundlePosToId(unsafeBundlePos([0, 0])));

    expect(regions[1]).toBe(regionPosToId(unsafeRegionPos([1, 0])));
    expect(regions[bundleSideLength]).toBe(
      regionPosToId(unsafeRegionPos([0, 1]))
    );
  });
});

describe("bundlePath", () => {
  it("gives each bundle a file of its own", () => {
    const paths = positions.map(pos => bundlePath(bundlePosToId(pos)));

    expect(new Set(paths).size).toBe(positions.length);
    for (const path of paths) expect(path).toMatch(/^bundle\/\d+\.data$/);
  });
});

describe("encBundleSave", () => {
  it("round-trips a bundle of regions which were never generated", () => {
    const bundle = Array.from(
      { length: bundleSideLength ** 2 },
      () => undefined
    );

    expect(encBundleSave.decode(encBundleSave.encode(bundle))).toEqual(bundle);
  });
});
