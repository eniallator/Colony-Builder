import {
  conveyorHead,
  conveyorLengthToTiles,
  conveyorSpan,
  getDataConfig,
  posToCornerPos,
  type ConveyorData,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { Vector } from "vectyped/classes";

import type { Atlas, AtlasSprite } from "../atlas.ts";
import { patternFor, variantIndex } from "../sprites/sprite.ts";
import {
  conveyorSpriteName,
  type ConveyorBend,
} from "../sprites/structure-sprites.ts";
import { frameOf } from "./frame.ts";

export interface Painter {
  ctx: CanvasRenderingContext2D;
  atlas: Atlas;
  textured: boolean;
  /** Seconds. */
  now: number;
}

export interface PaintOptions {
  /** Play the sprite's animation instead of showing its first frame. */
  animate?: boolean;
  /** The tile whose position picks which look of a sprite made of variants to show. */
  variantTile?: readonly [x: number, y: number];
}

/**
 * Where `sprite` is drawn on screen when standing on `foot`, `size` pixels to
 * each tile of its art: its top left corner and its width and height. Zoomed out
 * it is a flat square sitting on `foot`; otherwise it is centred horizontally
 * with its `ground` line at `foot`.
 */
export const spriteRect = (
  { atlas, textured }: Pick<Painter, "atlas" | "textured">,
  sprite: AtlasSprite,
  foot: Vector<2>,
  size: number
): { topLeft: Vector<2>; dimensions: Vector<2> } => {
  const width = size * (sprite.cols ?? 1);
  if (!textured) {
    const side = Math.max(1, Math.round(width));
    return {
      topLeft: foot
        .copy()
        .sub([side / 2, side])
        .round(),
      dimensions: Vector.create(side, side),
    };
  }

  return {
    topLeft: foot
      .copy()
      .sub([width / 2, (sprite.ground * size) / atlas.tileSize])
      .round(),
    dimensions: Vector.create(width, size * (sprite.rows ?? 1)),
  };
};

/**
 * Draws the sprite `name`, `size` pixels wide (and as many tiles tall as the
 * atlas says), standing on `foot`: centred horizontally, with the line the
 * sprite rests on (its `ground` in the atlas) at `foot`. Animated if `animate`
 * is set, otherwise its first frame. A sprite made of variants shows the one
 * that `variantTile` picks (the first without it), as tiles do. Zoomed out, it
 * becomes a flat square of the sprite's colour sitting on `foot`.
 */
export const paintSprite = (
  painter: Painter,
  name: string,
  foot: Vector<2>,
  size: number,
  { animate = false, variantTile = [0, 0] }: PaintOptions = {}
) => {
  const { ctx, atlas, textured, now } = painter;
  const sprite = atlas.sprites.get(name);
  if (sprite == null) return;

  const { topLeft, dimensions } = spriteRect(painter, sprite, foot, size);
  if (!textured) {
    ctx.fillStyle = sprite.colour;
    ctx.fillRect(...topLeft.toArray(), ...dimensions.toArray());
    return;
  }

  const cell =
    sprite.mode === "variants"
      ? sprite.cells.at(variantIndex(...variantTile, sprite.cells.length))
      : animate
        ? frameOf(sprite, sprite.cells, atlas.tileSize, now)
        : sprite.cells.at(0);
  if (cell == null) return;

  const { tileSize, sheet } = atlas;
  ctx.drawImage(
    sheet,
    ...Vector.create(...cell)
      .multiply(tileSize)
      .toArray(),
    tileSize * (sprite.cols ?? 1),
    tileSize * (sprite.rows ?? 1),
    ...topLeft.toArray(),
    ...dimensions.toArray()
  );
};

/** How faint the unfilled part of an item being made is. */
export const GHOST_ALPHA = 0.3;

/** How many art pixels wide and tall each chunk of fill is. */
export const CHUNK_PX = 2;

const chunkOrders = new Map<string, [col: number, row: number][]>();

/** Every chunk of art of this size, nearest to its bottom centre first. */
const chunksFromBottomCentre = (width: number, height: number) => {
  const key = `${width}x${height}`;
  const cached = chunkOrders.get(key);
  if (cached != null) return cached;

  const across = width / CHUNK_PX;
  const down = height / CHUNK_PX;
  const distFromBottomCentre = (col: number, row: number) =>
    (col + 0.5 - across / 2) ** 2 + (row + 0.5 - down) ** 2;
  const chunks = Array.from(
    { length: across * down },
    (_, i): [number, number] => [i % across, Math.floor(i / across)]
  ).sort(([ac, ar], [bc, br]) => {
    return distFromBottomCentre(ac, ar) - distFromBottomCentre(bc, br);
  });
  chunkOrders.set(key, chunks);
  return chunks;
};

/**
 * Draws the first frame of the sprite `name` standing on `foot` the way an item
 * being made is: all of it faint, and `share` of it (from 0 to 1) at full
 * alpha, in chunks growing out from its bottom centre. Nothing is drawn zoomed
 * out.
 */
export const paintFilling = (
  painter: Painter,
  name: string,
  foot: Vector<2>,
  size: number,
  share: number
) => {
  const { ctx, atlas, textured } = painter;
  const sprite = atlas.sprites.get(name);
  const cell = sprite?.cells.at(0);
  if (!textured || sprite == null || cell == null) return;

  const { tileSize, sheet } = atlas;
  const { topLeft, dimensions } = spriteRect(painter, sprite, foot, size);
  const source = Vector.create(...cell).multiply(tileSize);
  const artWidth = tileSize * (sprite.cols ?? 1);
  const artHeight = tileSize * (sprite.rows ?? 1);
  const scale = dimensions.x() / artWidth;
  const drawArea = (x: number, y: number, width: number, height: number) => {
    ctx.drawImage(
      sheet,
      source.x() + x,
      source.y() + y,
      width,
      height,
      topLeft.x() + x * scale,
      topLeft.y() + y * scale,
      width * scale,
      height * scale
    );
  };

  const alpha = ctx.globalAlpha;
  ctx.globalAlpha = alpha * GHOST_ALPHA;
  drawArea(0, 0, artWidth, artHeight);
  ctx.globalAlpha = alpha;

  const chunks = chunksFromBottomCentre(artWidth, artHeight);
  for (const [col, row] of chunks.slice(0, Math.round(share * chunks.length))) {
    drawArea(col * CHUNK_PX, row * CHUNK_PX, CHUNK_PX, CHUNK_PX);
  }
};

/**
 * Squared distance from `point` to the middle of the sprite `name` drawn on
 * `foot`, or null if the sprite is missing or `point` is outside its bounds.
 */
export const sqrDistToSpriteMiddle = (
  painter: Painter,
  name: string,
  foot: Vector<2>,
  size: number,
  point: Vector<2>
): number | null => {
  const sprite = painter.atlas.sprites.get(name);
  if (sprite == null) return null;

  const { topLeft, dimensions } = spriteRect(painter, sprite, foot, size);
  return point.inBounds(dimensions, topLeft)
    ? point.sqrDistTo(dimensions.copy().divide(2).add(topLeft))
    : null;
};

/**
 * Draws a belt as repeating tiles of its sprites: its head, with the bend if
 * it has one, then the rest of it straight. It lies on the ground, so it casts
 * no shadow. The tiles line up with its first one, so the animation runs on
 * unbroken from the head to the end. A world position is on screen at
 * `position * pxPerTile + origin`.
 */
export const paintConveyor = (
  painter: Painter,
  { worldPos, data }: { worldPos: [x: number, y: number]; data: ConveyorData },
  bend: ConveyorBend | null,
  origin: Vector<2>,
  pxPerTile: number
) => {
  const { ctx, atlas, textured, now } = painter;
  const { speed } = getDataConfig().conveyor;
  const anchor = conveyorHead(Vector.create(...worldPos), data);
  const tiles = conveyorLengthToTiles(data.length);
  const screenOf = (world: Vector<2>) =>
    world.copy().multiply(pxPerTile).add(origin).round();

  const firstTileCorner = screenOf(anchor.copy().sub(0.5));
  const scale = pxPerTile / atlas.tileSize;

  const spans = tuple(
    [conveyorSpriteName(data.facing, bend), 0, Math.min(1, tiles)],
    [conveyorSpriteName(data.facing), 1, tiles]
  );
  for (const [name, from, to] of spans) {
    const sprite = atlas.sprites.get(name);
    if (sprite == null || to <= from) continue;

    if (textured) {
      const frame = frameOf(sprite, sprite.frames, atlas.tileSize, now, speed);
      if (frame == null) continue;

      const pattern = patternFor(ctx, frame);
      const [e, f] = firstTileCorner.toArray();
      pattern.setTransform({ a: scale, d: scale, e, f });
      ctx.fillStyle = pattern;
    } else {
      ctx.fillStyle = sprite.colour;
    }

    const { position, bounds } = conveyorSpan(anchor, data.facing, from, to);
    const corner = posToCornerPos(position, bounds);
    const topLeft = screenOf(corner);
    const bottomRight = screenOf(
      corner.copy().add([bounds.width, bounds.height])
    );
    ctx.fillRect(...topLeft.toArray(), ...bottomRight.sub(topLeft).toArray());
  }
};

/**
 * Draws the sprite `name` standing on `foot`, with the `shadowName` sprite
 * beneath it (only when textured). Both rest on `foot` by their atlas ground
 * lines (a shadow's is the middle of its ellipse), so redrawing either one
 * needs no change here.
 */
export const paintWithShadow = (
  painter: Painter,
  shadowName: "shadow" | "shadow_small",
  name: string,
  foot: Vector<2>,
  size: number,
  options?: PaintOptions
) => {
  if (painter.textured) paintSprite(painter, shadowName, foot, size);
  paintSprite(painter, name, foot, size, options);
};
