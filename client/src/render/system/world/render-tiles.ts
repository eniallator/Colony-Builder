import type { Pos, Tile } from "@colony-builder/shared";
import { isString } from "deep-guards";
import { raise } from "niall-utils/core";
import { memoize } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { ClientSystem } from "../../../system.ts";
import { getAtlas } from "../../atlas.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";
import {
  patternFor,
  runsOf,
  usesTextures,
  variantIndex,
} from "../../sprites/sprite.ts";
import { frameOf } from "../frame.ts";

type FillStyle = string | CanvasPattern;

export const renderTiles: ClientSystem = ({
  canvas,
  ctx,
  camera,
  world,
  time,
}) => {
  const atlas = getAtlas();
  if (atlas == null) return;

  const pxPerTile = pxPerTileOf(camera);
  const textured = usesTextures(pxPerTile);
  const scale = pxPerTile / atlas.tileSize;
  const origin = screenOrigin(canvas, camera);

  const stylesFor = memoize(
    (tile: Tile): FillStyle[] | undefined => {
      const sprite = atlas.sprites.get(tile);
      if (sprite == null) return undefined;
      if (!textured) return [sprite.colour];
      if (sprite.mode === "variants") {
        return sprite.frames.map(frame => patternFor(ctx, frame));
      }

      const frame =
        frameOf(sprite, sprite.frames, atlas.tileSize, time.now) ??
        raise(new Error(`Sprite "${tile}" has no frames`));
      return [patternFor(ctx, frame)];
    },
    tile => tile
  );

  const cornerOf = (pos: Pos) =>
    pipe(pos, vector.multiply(pxPerTile), vector.add(origin), vector.floor);

  const [minX, minY] = pipe(origin, vector.divide(-pxPerTile), vector.floor);
  const [maxX, maxY] = pipe(
    [canvas.width, canvas.height],
    vector.sub(origin),
    vector.divide(pxPerTile),
    vector.floor
  );

  const paths = new Map<FillStyle, Path2D>();
  for (let y = minY; y <= maxY; y++) {
    const styleAt = (x: number) => {
      const tile = world.terrain.optTileAt([x, y]);
      const styles = tile != null ? stylesFor(tile) : undefined;
      return styles?.[variantIndex([x, y], styles.length)];
    };

    // Merge neighbours with the same look into one rect.
    for (const [style, start, end] of runsOf(minX, maxX + 1, styleAt)) {
      if (style != null) {
        const topLeft = cornerOf([start, y]);
        const size = vector.sub(cornerOf([end, y + 1]), topLeft);
        const path = paths.get(style) ?? new Path2D();
        path.rect(...topLeft, ...size);
        paths.set(style, path);
      }
    }
  }

  // Minifying (zoomed out but still textured) is smoothed; magnifying is not.
  ctx.imageSmoothingEnabled = scale < 1;
  // Scale the 16px art to the tile size, anchored so each tile shows one whole texture.
  const [e, f] = origin;
  const patternTransform = { a: scale, d: scale, e, f };
  for (const [style, path] of paths) {
    if (!isString(style)) style.setTransform(patternTransform);
    ctx.fillStyle = style;
    ctx.fill(path);
  }
};
