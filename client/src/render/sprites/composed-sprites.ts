// Composed sprites, each look drawn once into an atlas of its own.
import type {
  ComposedSpriteJson,
  Look,
  LookJson,
  LookName,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { memoize } from "niall-utils/data";

import {
  composedFrame,
  layerName,
  piecesOf,
  tintsOf,
} from "../../art/index.ts";
import type { Atlas, AtlasSprite } from "../atlas.ts";

// The most looks kept drawn at once.
const MAX_CACHED = 64;

const NOTHING_CHOSEN: Look = { parts: {}, colours: {} };

const contextOf = (canvas: OffscreenCanvas) =>
  canvas.getContext("2d") ?? raise(new Error("No 2D context"));

// The layer which says how a sprite is timed: held ones before worn ones.
const timingOf = (
  { sprites }: Atlas,
  look: LookJson,
  { look: lookName, view, overlay }: ComposedSpriteJson,
  chosen: Look
): AtlasSprite | undefined => {
  const pieces =
    overlay == null
      ? piecesOf(look, chosen)
      : [`${overlay}_front`, `${overlay}_behind`];
  const tints = tintsOf(look, chosen);
  return pieces
    .flatMap(piece =>
      tints.map(([name]) => layerName(lookName, piece, name, view))
    )
    .map(name => sprites.get(name))
    .find(sprite => sprite != null);
};

// The mean colour of what can be seen, and the line just below the lowest of it.
const measure = (
  frames: readonly Uint8ClampedArray[],
  width: number
): { colour: string; ground: number } => {
  const sum = [0, 0, 0];
  let seen = 0;
  let ground = 0;
  for (const frame of frames) {
    for (let at = 0; at < frame.length; at += 4) {
      if (Number(frame[at + 3]) === 0) continue;
      sum.forEach((total, channel) => {
        sum[channel] = total + Number(frame[at + channel]);
      });
      seen++;
      ground = Math.max(ground, Math.floor(at / 4 / width) + 1);
    }
  }
  const colour = sum
    .map(total =>
      Math.round(total / Math.max(1, seen))
        .toString(16)
        .padStart(2, "0")
    )
    .join("");
  return { colour: `#${colour}`, ground };
};

// An atlas of every sprite drawn from `lookName`, along with the shadows.
const composedAtlas = memoize(
  (atlas: Atlas, lookName: LookName, chosen: Look): Atlas => {
    const { tileSize, ink, composed } = atlas;
    const look =
      composed.looks[lookName] ??
      raise(new Error(`There is no look "${lookName}"`));
    const drawn = Object.entries(composed.sprites).flatMap(([name, sprite]) => {
      const timing =
        sprite.look === lookName
          ? timingOf(atlas, look, sprite, chosen)
          : undefined;
      return timing != null ? [{ name, sprite, timing }] : [];
    });
    const shadows = [...atlas.sprites].filter(([name]) =>
      name.startsWith("shadow")
    );

    const rows = drawn.length + shadows.length;
    const columns = Math.max(1, ...drawn.map(d => d.timing.cells.length));
    const sheet = new OffscreenCanvas(
      columns * tileSize,
      Math.max(1, rows) * tileSize
    );
    const sheetCtx = contextOf(sheet);
    const readCtx = contextOf(new OffscreenCanvas(tileSize, tileSize));

    const layerOf = (name: string, frame: number) => {
      const bitmap = atlas.sprites.get(name)?.frames[frame];
      if (bitmap == null) return undefined;
      readCtx.clearRect(0, 0, tileSize, tileSize);
      readCtx.drawImage(bitmap, 0, 0);
      return readCtx.getImageData(0, 0, tileSize, tileSize).data;
    };

    const sprites = drawn.map(
      ({ name, sprite, timing }, row): [string, AtlasSprite] => {
        const { cells, poses, frameSec } = timing;
        const frames = cells.map((_, frame) =>
          composedFrame(
            layerOf,
            look,
            sprite,
            chosen,
            frame,
            poses?.[frame] ?? frame,
            ink,
            [tileSize, tileSize]
          )
        );
        frames.forEach((pixels, frame) => {
          const image = sheetCtx.createImageData(tileSize, tileSize);
          image.data.set(pixels);
          sheetCtx.putImageData(image, frame * tileSize, row * tileSize);
        });
        return [
          name,
          {
            mode: "frames",
            cells: frames.map((_, frame) => [frame, row]),
            frames: [],
            ...measure(frames, tileSize),
            ...(frameSec != null && { frameSec }),
          },
        ];
      }
    );

    shadows.forEach(([name, shadow], i) => {
      const row = drawn.length + i;
      const [bitmap] = shadow.frames;
      if (bitmap == null) return;
      sheetCtx.drawImage(bitmap, 0, row * tileSize);
      sprites.push([name, { ...shadow, cells: [[0, row]] }]);
    });

    return {
      tileSize,
      ink,
      sheet: sheet.transferToImageBitmap(),
      sprites: new Map(sprites),
      composed: { looks: {}, sprites: {} },
    };
  },
  (_atlas, lookName, chosen) => JSON.stringify([lookName, chosen]),
  MAX_CACHED
);

// The atlas to draw the sprite `name` from, with what is `chosen` for it.
export const atlasFor = (
  atlas: Atlas,
  name: string,
  chosen: Look = NOTHING_CHOSEN
): Atlas => {
  const sprite = atlas.composed.sprites[name];
  return sprite == null ? atlas : composedAtlas(atlas, sprite.look, chosen);
};
