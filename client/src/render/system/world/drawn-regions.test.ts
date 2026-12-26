import {
  defaultWorldConfig,
  tiles,
  tileToId,
  type Pos,
  type RegionTiles,
  type Tile,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";

import type { Atlas } from "../../atlas.ts";
import { variantIndex } from "../../sprites/sprite.ts";
import {
  drawnRegionCacheFor,
  drawnRegionFor,
  trimDrawnRegions,
} from "./drawn-regions.ts";
import {
  atlasOf,
  createFakeContext,
  FakePath,
  FakePattern,
  spriteOf,
  type FakeContext,
} from "#test/render";

const { regionSideLength } = defaultWorldConfig.world;
const [tileA, tileB] = tiles;
const [colourA, colourB] = ["#aa0000", "#0000bb"];
const worldId = "world";

// A region of `tileA`, with the given tiles changed.
const regionOf = (...changes: [pos: Pos, tile: Tile][]): RegionTiles => {
  const region = Array.from({ length: regionSideLength ** 2 }, () =>
    tileToId(tileA)
  );
  for (const [[x, y], tile] of changes) {
    region[y * regionSideLength + x] = tileToId(tile);
  }
  return region;
};

const rectsOf = (shape: unknown) =>
  shape instanceof FakePath ? shape.rects : raise(new Error("Not a path"));

// Each test needs bitmaps of its own, since a bitmap's pattern is cached.
const makeBitmaps = () => [...spriteOf().frames, ...spriteOf().frames];

describe("drawnRegionFor", () => {
  // What every canvas made draws on, and the context it is given patterns by.
  let drawing: FakeContext;
  let main: FakeContext;
  // Asked for a context once by each canvas made.
  let getContext: MockInstance<HTMLCanvasElement["getContext"]>;

  beforeEach(() => {
    vi.stubGlobal("Path2D", FakePath);
    drawing = createFakeContext();
    main = createFakeContext();
    getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(drawing.ctx);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const draw = (
    atlas: Atlas,
    region: RegionTiles = regionOf(),
    pxPerTile = 2,
    corner: Pos = [0, 0]
  ) =>
    drawnRegionFor(
      drawnRegionCacheFor(atlas, worldId),
      region,
      corner,
      atlas,
      pxPerTile,
      regionSideLength,
      main.ctx
    );

  it("makes a canvas as large as the region is at that zoom", () => {
    const { canvas } = draw(atlasOf({ [tileA]: spriteOf() }), regionOf(), 4);

    expect(canvas.width).toBe(4 * regionSideLength);
    expect(canvas.height).toBe(4 * regionSideLength);
  });

  it("throws when a canvas cannot be drawn on", () => {
    getContext.mockReturnValue(null);

    expect(() => draw(atlasOf({ [tileA]: spriteOf() }))).toThrow(
      "Could not draw a region"
    );
  });

  describe("zoomed out", () => {
    // At 2px per tile the sprites are flat colours.
    const atlas = () =>
      atlasOf({
        [tileA]: spriteOf({ colour: colourA }),
        [tileB]: spriteOf({ colour: colourB }),
      });

    it("fills each row of a uniform region as one rect, all in one fill", () => {
      draw(atlas());

      expect(drawing.painted).toHaveLength(1);
      expect(drawing.painted[0]?.style).toBe(colourA);
      const rects = rectsOf(drawing.painted[0]?.shape);
      expect(rects).toHaveLength(regionSideLength);
      expect(rects[0]).toEqual([0, 0, 2 * regionSideLength, 2]);
      expect(rects[1]).toEqual([0, 2, 2 * regionSideLength, 2]);
    });

    it("splits a row where the tile changes, with one fill per look", () => {
      draw(atlas(), regionOf([[4, 0], tileB]));

      expect(drawing.painted.map(({ style }) => style)).toEqual([
        colourA,
        colourB,
      ]);
      expect(rectsOf(drawing.painted[0]?.shape)).toContainEqual([0, 0, 8, 2]);
      expect(rectsOf(drawing.painted[0]?.shape)).toContainEqual([
        10,
        0,
        2 * (regionSideLength - 5),
        2,
      ]);
      expect(rectsOf(drawing.painted[1]?.shape)).toEqual([[8, 0, 2, 2]]);
    });

    it("skips tiles whose sprite is not in the atlas", () => {
      draw(
        atlasOf({ [tileA]: spriteOf({ colour: colourA }) }),
        regionOf([[4, 0], tileB])
      );

      expect(drawing.painted.map(({ style }) => style)).toEqual([colourA]);
      expect(rectsOf(drawing.painted[0]?.shape)).toContainEqual([0, 0, 8, 2]);
    });

    it("draws what is animated as its flat colour", () => {
      const { animated } = draw(
        atlasOf({
          [tileA]: spriteOf({
            colour: colourA,
            frames: makeBitmaps(),
            frameSec: 1,
          }),
        })
      );

      expect(drawing.painted.map(({ style }) => style)).toEqual([colourA]);
      expect(animated.size).toBe(0);
    });

    it("needs no texture patterns", () => {
      draw(atlas());

      expect(main.context.createPattern).not.toHaveBeenCalled();
    });
  });

  describe("textured", () => {
    // 8px per tile is half the art's size: textured, and shrunk.
    const pxPerTile = 8;

    it("fills with the sprite's texture, scaled to the tile size and anchored to the region", () => {
      draw(atlasOf({ [tileA]: spriteOf() }), regionOf(), pxPerTile);

      expect(drawing.painted).toHaveLength(1);
      const pattern = drawing.painted[0]?.style;
      expect(pattern).toBeInstanceOf(FakePattern);
      expect((pattern as FakePattern).setTransform).toHaveBeenCalledWith({
        a: 0.5,
        d: 0.5,
        e: 0,
        f: 0,
      });
      expect(drawing.context.imageSmoothingEnabled).toBe(true);
    });

    it("does not smooth when the art is shown at its own size or larger", () => {
      draw(atlasOf({ [tileA]: spriteOf() }), regionOf(), 16);

      expect(drawing.context.imageSmoothingEnabled).toBe(false);
    });

    it("picks a variant by the tile's place in the world, and uses every texture", () => {
      const bitmaps = makeBitmaps();
      const corner: Pos = [regionSideLength, -regionSideLength];
      draw(
        atlasOf({ [tileA]: spriteOf({ mode: "variants", frames: bitmaps }) }),
        regionOf(),
        pxPerTile,
        corner
      );

      expect(new Set(drawing.painted.map(({ style }) => style)).size).toBe(
        bitmaps.length
      );

      // The texture of the tile's variant is the one painted over the tile.
      const tile: Pos = [4, 6];
      const expected =
        bitmaps[variantIndex(vector.add(corner, tile), bitmaps.length)];
      const made = main.context.createPattern.mock.calls.findIndex(
        ([bitmap]) => bitmap === expected
      );
      const inRegion = vector.multiply(tile, pxPerTile);
      const covering = drawing.painted.find(({ shape }) =>
        rectsOf(shape).some(([left, top, width, height]) =>
          vector.inBounds(inRegion, [width, height], [left, top])
        )
      );
      expect(covering?.style).toBe(
        main.context.createPattern.mock.results[made]?.value
      );
    });

    it("leaves what is animated to be drawn each frame, remembering where it is", () => {
      const sprite = spriteOf({ frames: makeBitmaps(), frameSec: 1 });

      const { animated } = draw(
        atlasOf({ [tileA]: sprite }),
        regionOf(),
        pxPerTile
      );

      expect(drawing.painted).toEqual([]);
      expect(main.context.createPattern).not.toHaveBeenCalled();
      const rects = rectsOf(animated.get(sprite));
      expect(rects).toHaveLength(regionSideLength);
      expect(rects[1]).toEqual([
        0,
        pxPerTile,
        pxPerTile * regionSideLength,
        pxPerTile,
      ]);
    });

    it("throws for a sprite with no frames", () => {
      expect(() =>
        draw(atlasOf({ [tileA]: spriteOf({ frames: [] }) }), regionOf(), 8)
      ).toThrow(`Sprite "${tileA}" has no frames`);
    });
  });

  describe("when asked for again", () => {
    const atlas = () => atlasOf({ [tileA]: spriteOf() });
    const canvasesMade = () => getContext.mock.calls.length;

    it("shares what is drawn for an atlas, and only for that atlas", () => {
      const first = atlas();

      const known = drawnRegionCacheFor(first, worldId);

      expect(drawnRegionCacheFor(first, worldId)).toBe(known);
      expect(drawnRegionCacheFor(atlas(), worldId)).not.toBe(known);
    });

    it("drops what was drawn for one world on turning to another", () => {
      const sheet = atlas();
      draw(sheet);

      expect(drawnRegionCacheFor(sheet, "another").size).toBe(0);
      expect(drawnRegionCacheFor(sheet, worldId).size).toBe(0);
    });

    it("draws a region once, however often it is asked for", () => {
      const sheet = atlas();
      const region = regionOf();

      const once = draw(sheet, region);
      const again = draw(sheet, region);

      expect(again).toBe(once);
      expect(canvasesMade()).toBe(1);
    });

    it("draws it again at another zoom", () => {
      const sheet = atlas();
      const region = regionOf();

      const near = draw(sheet, region, 2);
      const far = draw(sheet, region, 4);

      expect(far).not.toBe(near);
      expect(canvasesMade()).toBe(2);
      expect(far.canvas.width).toBe(4 * regionSideLength);
    });

    it("draws regions with tiles of their own separately", () => {
      const sheet = atlas();

      draw(sheet, regionOf());
      draw(sheet, regionOf());

      expect(canvasesMade()).toBe(2);
    });

    it("keeps the one asked for last at the end of the cache", () => {
      const sheet = atlas();
      const [first, second] = [regionOf(), regionOf()];

      draw(sheet, first);
      draw(sheet, second);
      draw(sheet, first);

      expect([...drawnRegionCacheFor(sheet, worldId).keys()]).toEqual([
        second,
        first,
      ]);
    });
  });

  describe("trimDrawnRegions", () => {
    // At 64px per tile a region is 2^20 pixels, so seventeen of them are over
    // what is kept.
    const drawSeventeen = () => {
      const sheet = atlasOf({ [tileA]: spriteOf() });
      const regions = Array.from({ length: 17 }, () => regionOf());
      for (const region of regions) draw(sheet, region, 64);
      return { cache: drawnRegionCacheFor(sheet, worldId), regions };
    };

    it("drops the least recently used ones past the limit, except any in view", () => {
      const { cache, regions } = drawSeventeen();
      const [first, second] = regions;
      const last = regions.at(-1);
      if (first == null || second == null || last == null) {
        throw new Error("Too few regions");
      }

      trimDrawnRegions(cache, new Set([first]));

      expect(cache.size).toBe(16);
      expect(cache.has(first)).toBe(true);
      expect(cache.has(second)).toBe(false);
      expect(cache.has(last)).toBe(true);
    });

    it("keeps everything while under the limit", () => {
      const sheet = atlasOf({ [tileA]: spriteOf() });
      const cache = drawnRegionCacheFor(sheet, worldId);
      for (let i = 0; i < 17; i++) draw(sheet, regionOf(), 2);

      trimDrawnRegions(cache, new Set());

      expect(cache.size).toBe(17);
    });
  });
});
