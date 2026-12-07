import { mkdirSync, writeFileSync } from "node:fs";
import type { TypeFromGuard } from "deep-guards";
import { raise } from "niall-utils/core";

import type { Cell, isAtlasJson } from "../../client/src/render/atlas.ts";
import { defaultDataConfig } from "../../shared/src/index.ts";
import { byteAt, TILE, tilesTall, type Pixels } from "./core.ts";
import { blit, encodePng } from "./png.ts";
import type { Sprite } from "./sprites/define.ts";
import { cloudMap } from "./sprites/fog.ts";

/** What `atlas.json` holds, as the client checks it. */
type AtlasJson = TypeFromGuard<typeof isAtlasJson>;

export const COLUMNS = 16;
export const OUT_DIR = new URL(
  "../../client/public/textures/",
  import.meta.url
);

/** How many tiles tall a sprite is (all of its frames are the same height). */
const heightOf = ({ name, frames, cols = 1 }: Sprite): number => {
  const [tall, ...rest] = frames.map(frame => tilesTall(frame, cols));
  if (
    tall == null ||
    !Number.isInteger(tall) ||
    rest.some(other => other !== tall)
  )
    throw new Error(
      `"${name}" frames must all be ${cols * TILE}px wide and a whole number of tiles tall`
    );
  return tall;
};

/**
 * Packs sprites left to right, top to bottom. A sprite's frames never wrap
 * across rows, and the atlas grows downwards as needed - there is no fixed cap.
 * Single-tile sprites come first, in order, then larger ones in bands of rows
 * that fit the tallest sprite in the band. A cell is the top left of a frame, so
 * a large sprite's cell is followed by the rest of its cells.
 * Returns `{ name: [[col, row], ...] }` (one cell per frame/variant).
 */
export const layout = (
  sprites: readonly Sprite[]
): { cells: Record<string, Cell[]>; rows: number } => {
  let col = 0;
  let row = 0;
  let bandRows = 1;
  const cells: Record<string, Cell[]> = {};
  const place = (sprite: Sprite) => {
    const { name, frames, cols = 1 } = sprite;
    const tall = heightOf(sprite);
    const wide = frames.length * cols;
    if (wide > COLUMNS)
      throw new Error(`"${name}" is ${wide} cells wide; max is ${COLUMNS}`);
    if (col + wide > COLUMNS) {
      col = 0;
      row += bandRows;
      bandRows = 1;
    }
    cells[name] = frames.map((_, i): Cell => [col + i * cols, row]);
    col += wide;
    bandRows = Math.max(bandRows, tall);
  };

  const isLarge = (sprite: Sprite) =>
    heightOf(sprite) > 1 || (sprite.cols ?? 1) > 1;
  sprites.filter(sprite => !isLarge(sprite)).forEach(place);
  // Larger sprites start a fresh band so they never overlap the rows above.
  col = COLUMNS;
  sprites.filter(isLarge).forEach(place);
  return { cells, rows: row + bandRows };
};

/**
 * Mean colour of a sprite's visible pixels across all its frames/variants, as
 * `#rrggbb`. Averaged in sRGB, which matches how a box-filter downscale looks;
 * pixels are weighted by alpha so transparent areas of items and entities don't
 * dilute it.
 */
export const averageColour = (frames: readonly Pixels[]): string => {
  const sum: [r: number, g: number, b: number] = [0, 0, 0];
  let weight = 0;
  for (const frame of frames) {
    for (let i = 0; i < frame.length; i += 4) {
      const alpha = byteAt(frame, i + 3);
      for (const c of [0, 1, 2] as const) {
        sum[c] += byteAt(frame, i + c) * alpha;
      }
      weight += alpha;
    }
  }
  if (weight === 0) return "#000000";
  return `#${sum
    .map(v =>
      Math.round(v / weight)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
};

/**
 * The flat colour the renderer draws instead of the texture when a tile is
 * smaller than 8px on screen (zoomed far out).
 */
export const flatColour = ({ colour, frames }: Sprite): string =>
  colour ?? averageColour(frames);

/**
 * The pixel line (counted down from the top of the sprite) just below its
 * lowest visible pixel across all its frames: where it rests on the ground.
 * The renderer lines shadows up with it. 0 for a fully transparent sprite.
 */
const lowestLine = (frames: readonly Pixels[], cols: number): number => {
  const width = TILE * cols;
  let line = 0;
  for (const frame of frames) {
    for (let y = frame.length / (width * 4) - 1; y >= line; y--) {
      for (let x = 0; x < width; x++) {
        if (byteAt(frame, (y * width + x) * 4 + 3) > 0) {
          line = y + 1;
          break;
        }
      }
    }
  }
  return line;
};

/** The `atlas.json` entry for one sprite (see define.ts for the metadata). */
const describe = (
  sprite: Sprite,
  cells: Cell[]
): AtlasJson["sprites"][string] => {
  const { name, frames, mode = "frames", ground, frameSec, stepPx } = sprite;
  const { cols = 1 } = sprite;
  if (
    mode === "frames" &&
    frames.length > 1 &&
    frameSec == null &&
    stepPx == null
  )
    throw new Error(
      `"${name}" has ${frames.length} animation frames but no frameSec or stepPx`
    );
  const tall = heightOf(sprite);
  return {
    mode,
    cells,
    colour: flatColour(sprite),
    ground: ground ?? lowestLine(frames, cols),
    // Optional fields are left out rather than written as null.
    ...(tall > 1 && { rows: tall }),
    ...(cols > 1 && { cols }),
    ...(frameSec != null && { frameSec }),
    ...(stepPx != null && { stepPx }),
    ...(sprite.raise != null && { raise: sprite.raise }),
  };
};

export const writeAtlas = (
  sprites: readonly Sprite[]
): { cells: Record<string, Cell[]>; rows: number } => {
  const { cells, rows } = layout(sprites);
  const width = COLUMNS * TILE;
  const height = rows * TILE;
  const pixels = new Uint8Array(width * height * 4);
  const cellsOf = (name: string): Cell[] =>
    cells[name] ?? raise(new Error(`"${name}" was not laid out`));
  for (const { name, frames, cols = 1 } of sprites) {
    cellsOf(name).forEach(([col, row], i) => {
      const frame = frames[i] ?? raise(new Error(`"${name}" lost a frame`));
      blit(pixels, width, frame, col * TILE, row * TILE, { copy: true, cols });
    });
  }
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(
    new URL("atlas.png", OUT_DIR),
    encodePng(width, height, pixels)
  );
  // The loading screen shows the fog before the atlas can be fetched (where
  // that is comes from the config the server sends), so it has a file to itself.
  const [fogTile = raise(new Error("There is no fog sprite"))] =
    sprites.find(({ name }) => name === "fog")?.frames ?? [];
  writeFileSync(new URL("fog.png", OUT_DIR), encodePng(TILE, TILE, fogTile));
  // Zoomed too far out for the fog tile, the fog is this map of cloud instead,
  // a pixel to each tile.
  const { cloudTiles } = defaultDataConfig.fog;
  writeFileSync(
    new URL("fog_clouds.png", OUT_DIR),
    encodePng(cloudTiles, cloudTiles, cloudMap(cloudTiles))
  );
  // atlas.json: `sprites[name] = { mode, cells: [[col, row], ...], colour:
  // "#rrggbb", ground, rows?, frameSec?, stepPx?, raise? }`. `rows` is how many tiles
  // tall each frame is (left out when 1); a cell is the frame's top-left tile.
  // `mode`: "variants" = pick one per tile; "frames" = animation (or a single
  // frame). Sprites that don't say are "frames".
  const json: AtlasJson = {
    tileSize: TILE,
    columns: COLUMNS,
    sprites: Object.fromEntries(
      sprites.map(sprite => [
        sprite.name,
        describe(sprite, cellsOf(sprite.name)),
      ])
    ),
  };
  writeFileSync(
    new URL("atlas.json", OUT_DIR),
    JSON.stringify(json, null, 2) + "\n"
  );
  return { cells, rows };
};
