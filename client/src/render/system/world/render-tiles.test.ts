import {
  defaultWorldConfig,
  regionPosToId,
  tiles,
  tileToId,
  unsafeRegionPos,
  World,
  type Pos,
} from "@colony-builder/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ClientSystemContext } from "../../../system.ts";
import { getAtlas, type Atlas } from "../../atlas.ts";
import {
  drawnRegionCacheFor,
  drawnRegionFor,
  trimDrawnRegions,
  type DrawnRegion,
  type DrawnRegionCache,
} from "./drawn-regions.ts";
import { renderTiles } from "./render-tiles.ts";
import {
  atlasOf,
  createFakeContext,
  createSystemArgs,
  FakePath,
  FakePattern,
  spriteOf,
} from "#test/render";

vi.mock("../../atlas.ts", () => ({ getAtlas: vi.fn() }));
// How a region is drawn is not under test here, only when it is copied.
vi.mock("./drawn-regions.ts", () => ({
  drawnRegionCacheFor: vi.fn(),
  drawnRegionFor: vi.fn(),
  trimDrawnRegions: vi.fn(),
}));

const { regionSideLength } = defaultWorldConfig.world;
const [tileA] = tiles;

// A world with a region of tiles at each of the given region positions.
const worldOf = (...regions: Pos[]) => {
  const world = new World();
  for (const [x, y] of regions) {
    world.terrain.add(
      regionPosToId(unsafeRegionPos([x, y])),
      Array.from({ length: regionSideLength ** 2 }, () => tileToId(tileA))
    );
  }
  return world;
};
const tilesAt = (world: World, [x, y]: Pos) =>
  world.terrain.get(regionPosToId(unsafeRegionPos([x, y])));

// The camera is on the middle of the first region, so at the zooms below the
// canvas shows all of it (2px per tile) or a part of it (8px per tile).
const regionCentre: Pos = [regionSideLength / 2, regionSideLength / 2];
const camera = (zoom: number) => ({ center: regionCentre, zoom });

describe("renderTiles", () => {
  const cache: DrawnRegionCache = new Map();
  const drawn = (animated: DrawnRegion["animated"] = new Map()) => ({
    canvas: document.createElement("canvas"),
    animated,
  });

  beforeEach(() => {
    vi.mocked(getAtlas).mockReset();
    vi.mocked(drawnRegionCacheFor).mockReset().mockReturnValue(cache);
    vi.mocked(drawnRegionFor).mockReset().mockReturnValue(drawn());
    vi.mocked(trimDrawnRegions).mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const render = (
    atlas: Atlas | undefined,
    overrides: Partial<ClientSystemContext>
  ) => {
    vi.mocked(getAtlas).mockReturnValue(atlas);
    const fake = createFakeContext();
    renderTiles(
      createSystemArgs({ ctx: fake.ctx, world: worldOf([0, 0]), ...overrides })
    );
    return fake;
  };

  it("draws nothing until the atlas has loaded", () => {
    const { context } = render(undefined, { camera: camera(1) });

    expect(context.drawImage).not.toHaveBeenCalled();
    expect(drawnRegionFor).not.toHaveBeenCalled();
  });

  it("draws nothing where the terrain has not loaded", () => {
    const { context } = render(atlasOf({}), {
      world: new World(),
      camera: camera(1),
    });

    expect(context.drawImage).not.toHaveBeenCalled();
    expect(drawnRegionFor).not.toHaveBeenCalled();
  });

  it("copies a region from its drawing, at its place on the canvas", () => {
    const atlas = atlasOf({});
    const world = worldOf([0, 0]);
    const drawing = drawn();
    vi.mocked(drawnRegionFor).mockReturnValue(drawing);

    const { ctx, context } = render(atlas, { world, camera: camera(1) });

    expect(drawnRegionFor).toHaveBeenCalledExactlyOnceWith(
      cache,
      tilesAt(world, [0, 0]),
      [0, 0],
      atlas,
      2,
      regionSideLength,
      ctx
    );
    // The origin is at (34, 9) on the canvas.
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(
      drawing.canvas,
      34,
      9
    );
  });

  it("draws each region in view where it belongs, and no others", () => {
    const world = worldOf([0, 0], [1, 0], [5, 5]);

    const { context } = render(atlasOf({}), { world, camera: camera(1) });

    expect(context.drawImage.mock.calls.map(([, x, y]) => [x, y])).toEqual([
      [34, 9],
      [34 + 2 * regionSideLength, 9],
    ]);
    expect(drawnRegionFor).toHaveBeenCalledTimes(2);
  });

  it("trims the drawings, keeping the regions in view", () => {
    const world = worldOf([0, 0], [1, 0], [5, 5]);

    render(atlasOf({}), { world, camera: camera(1) });

    expect(trimDrawnRegions).toHaveBeenCalledExactlyOnceWith(
      cache,
      new Set([tilesAt(world, [0, 0]), tilesAt(world, [1, 0])])
    );
  });

  describe("smoothing", () => {
    it("smooths when the art is shrunk", () => {
      const { context } = render(atlasOf({}), { camera: camera(3) });

      expect(context.imageSmoothingEnabled).toBe(true);
    });

    it("does not smooth when the art is shown at its own size or larger", () => {
      const { context } = render(atlasOf({}), { camera: camera(4) });

      expect(context.imageSmoothingEnabled).toBe(false);
    });
  });

  describe("what is animated", () => {
    // 8px per tile is half the art's size, with the canvas's origin here.
    const zoom = 3;
    const origin = [-14, -39] as const;
    // Each test needs bitmaps of its own, since a bitmap's pattern is cached.
    const makeBitmaps = () => [...spriteOf().frames, ...spriteOf().frames];
    const animatedBy = (sprite = spriteOf({ frameSec: 1 })) => {
      vi.stubGlobal("Path2D", FakePath);
      const path = new Path2D();
      vi.mocked(drawnRegionFor).mockReturnValue(
        drawn(new Map([[sprite, path]]))
      );
      return { path, sprite };
    };

    it("is drawn over the picture, in the frame that is showing now, anchored to the region", () => {
      const bitmaps = makeBitmaps();
      const { path } = animatedBy(spriteOf({ frames: bitmaps, frameSec: 1 }));

      const { context, painted } = render(atlasOf({}), {
        camera: camera(zoom),
        time: { now: 1, start: 0, lastFrame: 0.99, delta: 0.01 },
      });

      expect(context.createPattern).toHaveBeenCalledExactlyOnceWith(
        bitmaps[1],
        "repeat"
      );
      expect(painted).toHaveLength(1);
      expect(painted[0]?.shape).toBe(path);
      const pattern = painted[0]?.style;
      expect(pattern).toBeInstanceOf(FakePattern);
      expect((pattern as FakePattern).setTransform).toHaveBeenCalledWith({
        a: 0.5,
        d: 0.5,
        e: 0,
        f: 0,
      });
      expect(context.translate).toHaveBeenCalledExactlyOnceWith(...origin);
      expect(context.save).toHaveBeenCalledOnce();
      expect(context.restore).toHaveBeenCalledOnce();
      expect(context.drawImage.mock.invocationCallOrder[0]).toBeLessThan(
        context.fill.mock.invocationCallOrder[0] ?? 0
      );
    });

    it("leaves the context alone when there is none", () => {
      const { context } = render(atlasOf({}), { camera: camera(zoom) });

      expect(context.save).not.toHaveBeenCalled();
      expect(context.fill).not.toHaveBeenCalled();
    });

    it("throws for a sprite with no frames", () => {
      animatedBy(spriteOf({ frames: [] }));

      expect(() => render(atlasOf({}), { camera: camera(zoom) })).toThrow(
        "An animated sprite has no frames"
      );
    });
  });
});
