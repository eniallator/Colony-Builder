import {
  isAtlasJson,
  type AtlasJson,
  type SpriteJson,
} from "@colony-builder/shared";
import { attemptAsync, raise } from "niall-utils/core";
import { typedToEntries } from "niall-utils/data";
import { vector } from "vectyped/functional";

import { getClientConfig } from "../config/index.ts";

// A sprite's `atlas.json` entry, plus its cells cut out as bitmaps.
export interface AtlasSprite extends SpriteJson {
  // Each cell as its own bitmap, so it can become a repeating pattern.
  frames: ImageBitmap[];
}

export interface Atlas {
  tileSize: number;
  ink: AtlasJson["ink"];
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
