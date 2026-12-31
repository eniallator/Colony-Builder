// The picture of their character which a player sees while changing it.
import { idxToPos, type Appearance, type Facing } from "@colony-builder/shared";
import { raise, tuple } from "niall-utils/core";
import { vector } from "vectyped/functional";

import { getAtlas } from "../../render/atlas.ts";
import { lookAtlas } from "../../render/sprites/index.ts";

// The ways it is shown facing, filling one row of the picture after another.
const SHOWN = tuple("down", "right", "up", "left");
export const COLUMNS = 2;

/**
 * Draws `appearance` on `canvas`, facing each way asked for. The atlas loads
 * lazily, so this waits for it.
 */
export const paintPreview = (
  canvas: HTMLCanvasElement,
  appearance: Appearance,
  shown: readonly Facing[] = SHOWN
): void => {
  const atlas = getAtlas();
  if (atlas == null) {
    requestAnimationFrame(() => {
      paintPreview(canvas, appearance, shown);
    });
    return;
  }
  const columns = Math.min(COLUMNS, shown.length);

  const { tileSize, sheet, sprites } = lookAtlas(atlas, appearance);
  const ctx = canvas.getContext("2d") ?? raise(new Error("No 2D context"));
  // Sizing it also clears it.
  canvas.width = columns * tileSize;
  canvas.height = Math.ceil(shown.length / columns) * tileSize;

  shown.forEach((dir, i) => {
    const cell = sprites.get(`player_${dir}`)?.cells[0];
    if (cell == null) return;
    ctx.drawImage(
      sheet,
      ...vector.multiply(cell, tileSize),
      tileSize,
      tileSize,
      ...vector.multiply(idxToPos(i, columns), tileSize),
      tileSize,
      tileSize
    );
  });
};
