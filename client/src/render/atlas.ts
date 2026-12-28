import {
  isArrayOf,
  isInteger,
  isNumber,
  isObjectOf,
  isOneOf,
  isOptional,
  isRecordOf,
  isString,
  isTupleOf,
  type TypeFromGuard,
} from "deep-guards";
import { attemptAsync, raise, tuple } from "niall-utils/core";
import { typedToEntries } from "niall-utils/data";
import { vector } from "vectyped/functional";

import { getClientConfig } from "../config/index.ts";

const SPRITE_MODES = tuple("variants", "frames");
const isSpriteMode = isOneOf(...SPRITE_MODES);
export type SpriteMode = TypeFromGuard<typeof isSpriteMode>;

const isCell = isTupleOf(isInteger, isInteger);
export type Cell = TypeFromGuard<typeof isCell>;

const isSpriteJson = isObjectOf({
  // `variants`: interchangeable looks. `frames`: an animation (or one frame).
  mode: isSpriteMode,
  // Where each variant/frame sits in the sheet, as `[column, row]`.
  cells: isArrayOf(isCell),
  // Mean colour of the sprite, drawn instead of the texture when zoomed out.
  colour: isString,
  // Pixel line (from the top of the sprite) the sprite rests on.
  ground: isNumber,
  // How many tiles tall each frame is (1 when left out).
  rows: isOptional(isInteger),
  // How many tiles wide each frame is (1 when left out).
  cols: isOptional(isInteger),
  // How long each animation frame shows, in seconds.
  frameSec: isOptional(isNumber),
  // How many art pixels the animation moves per frame, for animations that
  // depict motion at a game speed. The frame time comes from that speed.
  stepPx: isOptional(isNumber),
  // How many art pixels the sprite stands above the ground, for surfaces
  // things ride on: whatever rides it is drawn that much higher.
  raise: isOptional(isNumber),
  // Which walk frame the body is on during each frame of an animation.
  poses: isOptional(isArrayOf(isInteger)),
});
type SpriteJson = TypeFromGuard<typeof isSpriteJson>;

export const isAtlasJson = isObjectOf({
  tileSize: isInteger,
  columns: isInteger,
  // The grey which tints to exactly the chosen colour, and the outline colour.
  ink: isObjectOf({ tintBase: isInteger, outline: isString }),
  sprites: isRecordOf(isString, isSpriteJson),
});

// A sprite's `atlas.json` entry, plus its cells cut out as bitmaps.
export interface AtlasSprite extends SpriteJson {
  // Each cell as its own bitmap, so it can become a repeating pattern.
  frames: ImageBitmap[];
}

export interface Atlas {
  tileSize: number;
  ink: TypeFromGuard<typeof isAtlasJson>["ink"];
  sheet: ImageBitmap;
  sprites: ReadonlyMap<string, AtlasSprite>;
}

const fetchOk = async (url: string): Promise<Response> => {
  const response = await fetch(url);
  return response.ok
    ? response
    : raise(new Error(`Failed to load ${url} (${response.status})`));
};

export const loadAtlas = async (): Promise<Atlas> => {
  const { baseUrl } = getClientConfig().textures;
  const jsonUrl = `${baseUrl}atlas.json`;
  const [json, sheet] = await Promise.all([
    fetchOk(jsonUrl).then((response): Promise<unknown> => response.json()),
    fetchOk(`${baseUrl}atlas.png`).then(async response =>
      createImageBitmap(await response.blob(), { colorSpaceConversion: "none" })
    ),
  ]);
  const { tileSize, ink, sprites } = isAtlasJson(json)
    ? json
    : raise(new Error(`${jsonUrl} is not a valid texture atlas`));

  const entries = await Promise.all(
    typedToEntries(sprites).map(
      async ([name, { cells, ...rest }]): Promise<[string, AtlasSprite]> => {
        const frames = await Promise.all(
          cells.map(cell =>
            createImageBitmap(
              sheet,
              ...vector.multiply(cell, tileSize),
              tileSize * (rest.cols ?? 1),
              tileSize * (rest.rows ?? 1)
            )
          )
        );
        return [name, { ...rest, cells, frames }];
      }
    )
  );

  return { tileSize, ink, sheet, sprites: new Map(entries) };
};

let loadedAtlas: Atlas | undefined = undefined;
let loadRequested = false;

export const getAtlas = (): Atlas | undefined => {
  if (!loadRequested) {
    loadRequested = true;
    void attemptAsync(loadAtlas, error => {
      console.error("Failed to load the texture atlas", error);
      return undefined;
    }).then(atlas => {
      loadedAtlas = atlas ?? undefined;
    });
  }
  return loadedAtlas;
};
