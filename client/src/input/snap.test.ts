import { World, type Pos } from "@colony-builder/shared";
import { describe, expect, it, vi } from "vitest";

import { snapped, tilesNear, type SnapSource } from "./snap.ts";

describe("tilesNear", () => {
  const point: Pos = [5.25, 7.75];

  it("is the centres of the tiles round the tile the point is in", () => {
    const tiles = tilesNear(point, 1);

    expect(tiles).toHaveLength(9);
    expect(tiles).toEqual(
      expect.arrayContaining([
        [4.5, 6.5],
        [5.5, 7.5],
        [6.5, 8.5],
      ])
    );
  });

  it("reaches a whole tile further for a part of one", () => {
    expect(tilesNear(point, 0.2)).toHaveLength(9);
    expect(tilesNear(point, 1.5)).toHaveLength(25);
  });

  it("is just the tile the point is in, with no distance", () => {
    expect(tilesNear(point, 0)).toEqual([[5.5, 7.5]]);
  });
});

describe("snapped", () => {
  const world = new World();
  const point: Pos = [5, 5];
  const distance = 1;
  const near: Pos = [5.5, 5];
  const nearer: Pos = [5, 5.25];
  const far: Pos = [8, 5];
  const offering =
    (...spots: Pos[]): SnapSource =>
    () =>
      spots;

  it("is the nearest of the spots which are within the distance", () => {
    expect(snapped(world, point, [offering(far, near, nearer)], distance)).toBe(
      nearer
    );
  });

  it("gathers the spots of every source", () => {
    const sources = [offering(far), offering(near), offering()];

    expect(snapped(world, point, sources, distance)).toBe(near);
  });

  it("is the point itself where nothing is within the distance", () => {
    expect(snapped(world, point, [offering(far)], distance)).toBe(point);
    expect(snapped(world, point, [], distance)).toBe(point);
  });

  it("asks each source with the world, the point and the distance", () => {
    const source = vi.fn<SnapSource>(() => []);

    snapped(world, point, [source], distance);

    expect(source).toHaveBeenCalledExactlyOnceWith(world, point, distance);
  });
});
