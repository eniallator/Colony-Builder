import { mkdirSync, writeFileSync } from "node:fs";
import type { TypeFromGuard } from "deep-guards";
import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { defaultClientConfig } from "../../client/src/config/defaults.ts";
import type { Cell, isAtlasJson } from "../../client/src/render/atlas.ts";
import { idxToPos, posToIdx } from "../../shared/src/index.ts";
import { byteAt, hex, pixelAt, TILE, tilesTall, type Pixels } from "./core.ts";
import { PALETTE } from "./palette.ts";
import { blit, encodePng } from "./png.ts";
import type { Sprite } from "./sprites/define.ts";
import { cloudMap } from "./sprites/fog.ts";

// What `atlas.json` holds, as the client checks it.
type AtlasJson = TypeFromGuard<typeof isAtlasJson>;

export const OUT_DIR = new URL(
  "../../client/public/textures/",
  import.meta.url
);

// How many tiles tall a sprite is (all of its frames are the same height).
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
 * Packs each frame into the first free space, tallest then widest first, so that
 * smaller ones fill the gaps. The atlas is as wide as keeps it near square. A
 * cell is the top left of a frame, so a large frame's cell is followed by the
 * rest of its cells.
 * Returns `{ name: [[col, row], ...] }` (one cell per frame/variant).
 */
export const layout = (
  sprites: readonly Sprite[]
): { cells: Record<string, Cell[]>; columns: number; rows: number } => {
  const taken = new Set<number>();
  const cells: Record<string, Cell[]> = {};
  let rows = 0;
  const sized = sprites
    .map(sprite => ({
      ...sprite,
      tall: heightOf(sprite),
    }))
    .sort((a, b) => b.tall - a.tall || (b.cols ?? 1) - (a.cols ?? 1));
  const area = sized.reduce(
    (total, { frames, cols = 1, tall }) => total + frames.length * cols * tall,
    0
  );
  const columns = Math.max(
    Math.ceil(Math.sqrt(area)),
    ...sized.map(({ cols = 1 }) => cols)
  );

  for (const { name, frames, cols = 1, tall } of sized) {
    cells[name] = frames.map((): Cell => {
      let start = -1;
      let covered: number[];
      do {
        start++;
        covered = Array.from(
          { length: cols * tall },
          (_, i) => start + posToIdx(idxToPos(i, cols), columns)
        );
      } while (
        idxToPos(start, columns)[0] + cols > columns ||
        covered.some(idx => taken.has(idx))
      );
      covered.forEach(idx => taken.add(idx));
      const [col, row] = idxToPos(start, columns);
      rows = Math.max(rows, row + tall);
      return [col, row];
    });
  }
  return { cells, columns, rows };
};

/**
 * Mean colour of a sprite's visible pixels across all its frames/variants, as
 * `#rrggbb`. Averaged in sRGB, which matches how a box-filter downscale looks;
 * pixels are weighted by alpha so transparent areas of items and entities don't
 * dilute it.
 */
export const averageColour = (frames: readonly Pixels[]): string => {
  let sum: readonly [r: number, g: number, b: number] = [0, 0, 0];
  let weight = 0;
  for (const frame of frames) {
    for (let i = 0; i < frame.length; i += 4) {
      const alpha = byteAt(frame, i + 3);
      const rgb = [
        byteAt(frame, i),
        byteAt(frame, i + 1),
        byteAt(frame, i + 2),
      ] as const;
      sum = pipe(rgb, vector.multiply(alpha), vector.add(sum));
      weight += alpha;
    }
  }
  if (weight === 0) return "#000000";
  return `#${pipe(sum, vector.divide(weight), vector.round())
    .map(v => v.toString(16).padStart(2, "0"))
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
        if (byteAt(frame, pixelAt([x, y], width) + 3) > 0) {
          line = y + 1;
          break;
        }
      }
    }
  }
  return line;
};

// The `atlas.json` entry for one sprite (see define.ts for the metadata).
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
    ...(sprite.poses != null && { poses: sprite.poses }),
  };
};

export const writeAtlas = (
  sprites: readonly Sprite[]
): { cells: Record<string, Cell[]>; columns: number; rows: number } => {
  const { cells, columns, rows } = layout(sprites);
  const size = vector.multiply([columns, rows], TILE);
  const [width, height] = size;
  const pixels = new Uint8Array(width * height * 4);
  const cellsOf = (name: string): Cell[] =>
    cells[name] ?? raise(new Error(`"${name}" was not laid out`));
  for (const { name, frames, cols = 1 } of sprites) {
    cellsOf(name).forEach((cell, i) => {
      const frame = frames[i] ?? raise(new Error(`"${name}" lost a frame`));
      blit(pixels, width, frame, vector.multiply(cell, TILE), {
        copy: true,
        cols,
      });
    });
  }
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(new URL("atlas.png", OUT_DIR), encodePng(size, pixels));
  // The loading screen shows the fog before the atlas can be fetched, so it has
  // a file to itself.
  const [fogTile = raise(new Error("There is no fog sprite"))] =
    sprites.find(({ name }) => name === "fog")?.frames ?? [];
  writeFileSync(new URL("fog.png", OUT_DIR), encodePng([TILE, TILE], fogTile));
  // Zoomed too far out for the fog tile, the fog is this map of cloud instead,
  // a pixel to each tile.
  const { cloudTiles } = defaultClientConfig.fog;
  writeFileSync(
    new URL("fog_clouds.png", OUT_DIR),
    encodePng([cloudTiles, cloudTiles], cloudMap(cloudTiles))
  );
  // Says where each sprite is on the sheet, and how it is drawn.
  const json: AtlasJson = {
    tileSize: TILE,
    columns,
    // How the client tints and outlines the art it composes.
    ink: { tintBase: hex(PALETTE.tint.mid)[0], outline: PALETTE.outline },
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
  return { cells, columns, rows };
};
