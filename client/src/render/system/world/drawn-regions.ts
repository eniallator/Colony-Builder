import {
  idToTile,
  type Pos,
  type RegionTiles,
  type Tile,
} from "@colony-builder/shared";
import { isString } from "deep-guards";
import { raise } from "niall-utils/core";
import { memoize } from "niall-utils/data";

import type { Atlas, AtlasSprite } from "../../atlas.ts";
import {
  patternFor,
  runsOf,
  usesTextures,
  variantIndex,
} from "../../sprites/sprite.ts";

type FillStyle = string | CanvasPattern;

// How the tiles of a region look: a colour or texture, or a sprite which is
// animated, and so is drawn each frame.
type Look = FillStyle | AtlasSprite;
const isAnimated = (look: Look): look is AtlasSprite =>
  typeof look === "object" && "frames" in look;

/**
 * A region's tiles drawn once at one zoom, so a frame only has to copy them.
 */
export interface DrawnRegion {
  canvas: HTMLCanvasElement;
  // Where its animated tiles are, in its own pixels, for each sprite.
  animated: Map<AtlasSprite, Path2D>;
}

interface CachedDrawnRegion extends DrawnRegion {
  pxPerTile: number;
}

// The regions drawn for an atlas, the least recently used first.
export type DrawnRegionCache = Map<RegionTiles, CachedDrawnRegion>;

// Drawn regions are only dropped to stay under this many pixels, and never
// while in view.
const MAX_DRAWN_PIXELS = 2 ** 24;

const caches = new WeakMap<
  Atlas,
  { worldId: string | undefined; regions: DrawnRegionCache }
>();

/**
 * The regions of a world drawn for an atlas, as ones drawn from another would
 * look different. Those of any other world are dropped.
 */
export const drawnRegionCacheFor = (
  atlas: Atlas,
  worldId: string | undefined
): DrawnRegionCache => {
  const known = caches.get(atlas);
  if (known != null && known.worldId === worldId) return known.regions;

  const regions: DrawnRegionCache = new Map();
  caches.set(atlas, { worldId, regions });
  return regions;
};

// The path kept for `key`, made if there is none yet.
const pathFor = <K>(paths: Map<K, Path2D>, key: K): Path2D => {
  const known = paths.get(key);
  if (known != null) return known;

  const made = new Path2D();
  paths.set(key, made);
  return made;
};

// Draws the tiles of a region, whose first tile is at `corner`.
const drawRegion = (
  tiles: RegionTiles,
  corner: Pos,
  atlas: Atlas,
  pxPerTile: number,
  regionSideLength: number,
  ctx: CanvasRenderingContext2D
): CachedDrawnRegion => {
  const size = regionSideLength * pxPerTile;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const regionCtx =
    canvas.getContext("2d") ?? raise(new Error("Could not draw a region"));

  const textured = usesTextures(pxPerTile);
  const scale = pxPerTile / atlas.tileSize;

  const looksFor = memoize(
    (tile: Tile): FillStyle[] | AtlasSprite | undefined => {
      const sprite = atlas.sprites.get(tile);
      if (sprite == null) return undefined;
      if (!textured) return [sprite.colour];
      if (sprite.mode === "variants") {
        return sprite.frames.map(frame => patternFor(ctx, frame));
      }
      if (sprite.frames.length > 1) return sprite;

      const [frame = raise(new Error(`Sprite "${tile}" has no frames`))] =
        sprite.frames;
      return [patternFor(ctx, frame)];
    },
    tile => tile
  );

  const paths = new Map<FillStyle, Path2D>();
  const animated = new Map<AtlasSprite, Path2D>();
  for (let y = 0; y < regionSideLength; y++) {
    const rowStart = y * regionSideLength;
    const looks = tiles
      .slice(rowStart, rowStart + regionSideLength)
      .map((id, x): Look | undefined => {
        const options = looksFor(idToTile(id));
        return Array.isArray(options)
          ? options[
              variantIndex([corner[0] + x, corner[1] + y], options.length)
            ]
          : options;
      });

    // Merge neighbours with the same look into one rect.
    for (const [look, start, end] of runsOf(
      0,
      regionSideLength,
      x => looks[x]
    )) {
      if (look == null) continue;

      const path = isAnimated(look)
        ? pathFor(animated, look)
        : pathFor(paths, look);
      path.rect(
        start * pxPerTile,
        y * pxPerTile,
        (end - start) * pxPerTile,
        pxPerTile
      );
    }
  }

  // Minifying (zoomed out but still textured) is smoothed; magnifying is not.
  regionCtx.imageSmoothingEnabled = scale < 1;
  // Scale the 16px art to the tile size, anchored so each tile shows one whole texture.
  const patternTransform = { a: scale, d: scale, e: 0, f: 0 };
  for (const [style, path] of paths) {
    if (!isString(style)) style.setTransform(patternTransform);
    regionCtx.fillStyle = style;
    regionCtx.fill(path);
  }

  return { canvas, animated, pxPerTile };
};

/**
 * A region drawn, if it has not been at this zoom, marked as the one used most
 * recently.
 */
export const drawnRegionFor = (
  cache: DrawnRegionCache,
  tiles: RegionTiles,
  corner: Pos,
  atlas: Atlas,
  pxPerTile: number,
  regionSideLength: number,
  ctx: CanvasRenderingContext2D
): DrawnRegion => {
  const known = cache.get(tiles);
  cache.delete(tiles);
  const drawn =
    known?.pxPerTile === pxPerTile
      ? known
      : drawRegion(tiles, corner, atlas, pxPerTile, regionSideLength, ctx);
  cache.set(tiles, drawn);
  return drawn;
};

/**
 * Drops the drawn regions used least recently, other than those `inView`,
 * until the rest take up no more than a fixed number of pixels.
 */
export const trimDrawnRegions = (
  cache: DrawnRegionCache,
  inView: ReadonlySet<RegionTiles>
): void => {
  let pixels = 0;
  for (const { canvas } of cache.values()) {
    pixels += canvas.width * canvas.height;
  }

  for (const [tiles, { canvas }] of cache) {
    if (pixels <= MAX_DRAWN_PIXELS) return;
    if (inView.has(tiles)) continue;

    cache.delete(tiles);
    pixels -= canvas.width * canvas.height;
  }
};
