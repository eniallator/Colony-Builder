import { raise } from "niall-utils/core";

import type { Atlas } from "../atlas.ts";

// What washes over the art, and the flat colour it becomes zoomed out.
export const REFUSED_WASH = "rgba(224, 56, 56, 0.4)";
export const REFUSED_COLOUR = "#e03838";

const refused = new WeakMap<Atlas, Atlas>();

// The atlas with its art turned red, for showing what can't be done.
export const refusedAtlas = (atlas: Atlas): Atlas => {
  const made = refused.get(atlas);
  if (made != null) return made;

  const { width, height } = atlas.sheet;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d") ?? raise(new Error("No 2D context"));
  ctx.drawImage(atlas.sheet, 0, 0);
  // Only over what is already drawn.
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = REFUSED_WASH;
  ctx.fillRect(0, 0, width, height);

  const red: Atlas = {
    ...atlas,
    sheet: canvas.transferToImageBitmap(),
    sprites: new Map(
      [...atlas.sprites].map(([name, sprite]) => [
        name,
        { ...sprite, colour: REFUSED_COLOUR },
      ])
    ),
  };
  refused.set(atlas, red);
  return red;
};
