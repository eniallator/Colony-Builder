// Each player's look, drawn once into an atlas of its own.
import { FACINGS, type Appearance, type Facing } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { memoize } from "niall-utils/data";

import {
  characterAnimations,
  characterFrame,
  layerTints,
  partName,
  type CharacterAnimation,
} from "../../art/index.ts";
import type { Atlas, AtlasSprite } from "../atlas.ts";

// The most looks kept drawn at once.
const MAX_CACHED = 64;

// The most frames any animation has.
const MAX_FRAMES = 4;

const contextOf = (canvas: OffscreenCanvas) =>
  canvas.getContext("2d") ?? raise(new Error("No 2D context"));

// The sprite which says how an animation is timed, facing one way.
const timingOf = (
  { sprites }: Atlas,
  animation: CharacterAnimation,
  dir: Facing
): AtlasSprite | undefined => {
  const pieces =
    animation === "walk"
      ? ["head"]
      : [`${animation}_front`, `${animation}_behind`];
  return pieces
    .flatMap(piece => layerTints.map(tint => partName(piece, tint, dir)))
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

/**
 * An atlas holding the player sprites as `appearance` looks, composed from the
 * pieces in `atlas`, along with the shadow they stand on.
 */
export const lookAtlas = memoize(
  (atlas: Atlas, appearance: Appearance): Atlas => {
    const { tileSize, ink } = atlas;
    const shadow = atlas.sprites.get("shadow");
    const rows = characterAnimations.length * FACINGS.length + 1;
    const sheet = new OffscreenCanvas(MAX_FRAMES * tileSize, rows * tileSize);
    const sheetCtx = contextOf(sheet);
    const readCtx = contextOf(new OffscreenCanvas(tileSize, tileSize));

    const layerOf = (name: string, frame: number) => {
      const bitmap = atlas.sprites.get(name)?.frames[frame];
      if (bitmap == null) return undefined;
      readCtx.clearRect(0, 0, tileSize, tileSize);
      readCtx.drawImage(bitmap, 0, 0);
      return readCtx.getImageData(0, 0, tileSize, tileSize).data;
    };

    const looks = characterAnimations.flatMap(animation =>
      FACINGS.map(dir => ({ animation, dir }))
    );
    const sprites = looks.flatMap(
      ({ animation, dir }, row): [string, AtlasSprite][] => {
        const timing = timingOf(atlas, animation, dir);
        if (timing == null) return [];
        const { cells, poses, frameSec } = timing;

        const frames = cells.map((_, frame) =>
          characterFrame(
            layerOf,
            appearance,
            animation,
            dir,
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

        const name =
          animation === "walk" ? `player_${dir}` : `player_${animation}_${dir}`;
        return [
          [
            name,
            {
              mode: "frames",
              cells: frames.map((_, frame) => [frame, row]),
              frames: [],
              ...measure(frames, tileSize),
              ...(frameSec != null && { frameSec }),
            },
          ],
        ];
      }
    );

    const bitmap = shadow?.frames[0];
    if (shadow != null && bitmap != null) {
      sheetCtx.drawImage(bitmap, 0, (rows - 1) * tileSize);
      sprites.push(["shadow", { ...shadow, cells: [[0, rows - 1]] }]);
    }

    return {
      tileSize,
      ink,
      sheet: sheet.transferToImageBitmap(),
      sprites: new Map(sprites),
    };
  },
  (_atlas, appearance) => JSON.stringify(appearance),
  MAX_CACHED
);
