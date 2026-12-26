import {
  getWorldConfig,
  regionPosToId,
  unsafeRegionPos,
  type Pos,
  type RegionTiles,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { ClientSystem } from "../../../system.ts";
import { getAtlas } from "../../atlas.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";
import { patternFor } from "../../sprites/sprite.ts";
import { frameOf } from "../frame.ts";
import {
  drawnRegionCacheFor,
  drawnRegionFor,
  trimDrawnRegions,
  type DrawnRegion,
} from "./drawn-regions.ts";

export const renderTiles: ClientSystem = ({
  canvas,
  ctx,
  camera,
  world,
  worldId,
  time,
}) => {
  const atlas = getAtlas();
  if (atlas == null) return;

  const pxPerTile = pxPerTileOf(camera);
  const scale = pxPerTile / atlas.tileSize;
  const origin = screenOrigin(canvas, camera);
  const { regionSideLength } = getWorldConfig().world;
  const cache = drawnRegionCacheFor(atlas, worldId);

  const [minX, minY] = pipe(origin, vector.divide(-pxPerTile), vector.floor);
  const [maxX, maxY] = pipe(
    [canvas.width, canvas.height],
    vector.sub(origin),
    vector.divide(pxPerTile),
    vector.floor
  );

  // Each region in view is copied from its drawing, which is only made anew
  // when it has not been drawn at this zoom.
  const inView = new Set<RegionTiles>();
  const shown: { drawn: DrawnRegion; corner: Pos }[] = [];
  for (
    let regionY = Math.floor(minY / regionSideLength);
    regionY <= Math.floor(maxY / regionSideLength);
    regionY++
  ) {
    for (
      let regionX = Math.floor(minX / regionSideLength);
      regionX <= Math.floor(maxX / regionSideLength);
      regionX++
    ) {
      const tiles = world.terrain.optGet(
        regionPosToId(unsafeRegionPos([regionX, regionY]))
      );
      if (tiles == null) continue;

      const firstTile: Pos = [
        regionX * regionSideLength,
        regionY * regionSideLength,
      ];
      const drawn = drawnRegionFor(
        cache,
        tiles,
        firstTile,
        atlas,
        pxPerTile,
        regionSideLength,
        ctx
      );
      const corner = pipe(
        firstTile,
        vector.multiply(pxPerTile),
        vector.add(origin)
      );
      ctx.drawImage(drawn.canvas, ...corner);
      inView.add(tiles);
      shown.push({ drawn, corner });
    }
  }

  // What moves is drawn over them as it is in this frame.
  ctx.imageSmoothingEnabled = scale < 1;
  const patternTransform = { a: scale, d: scale, e: 0, f: 0 };
  for (const { drawn, corner } of shown) {
    if (drawn.animated.size === 0) continue;

    ctx.save();
    ctx.translate(...corner);
    for (const [sprite, path] of drawn.animated) {
      const frame =
        frameOf(sprite, sprite.frames, atlas.tileSize, time.now) ??
        raise(new Error("An animated sprite has no frames"));
      const pattern = patternFor(ctx, frame);
      pattern.setTransform(patternTransform);
      ctx.fillStyle = pattern;
      ctx.fill(path);
    }
    ctx.restore();
  }

  trimDrawnRegions(cache, inView);
};
