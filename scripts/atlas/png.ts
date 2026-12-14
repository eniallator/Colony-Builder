import { crc32, deflateSync } from "node:zlib";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { idxToPos, type Pos } from "../../shared/src/geometry/pos.ts";
import { byteAt, pixelAt, TILE, type Pixels } from "./core.ts";

const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
};

/** Minimal dependency-free RGBA PNG encoder. */
export const encodePng = ([width, height]: Pos, rgba: Pixels): Buffer => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1
    );
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
};

/** Copies a sprite into `dst`, optionally upscaled; `alpha: "copy"` keeps raw RGBA. */
export const blit = (
  dst: Pixels,
  dstWidth: number,
  sprite: Pixels,
  origin: Pos,
  {
    scale = 1,
    copy = false,
    cols = 1,
  }: { scale?: number; copy?: boolean; cols?: number } = {}
): void => {
  const width = TILE * cols;
  for (let i = 0; i < sprite.length / 4; i++) {
    const at = idxToPos(i, width);
    const from = pixelAt(at, width);
    const a = byteAt(sprite, from + 3) / 255;
    if (a === 0 && !copy) continue;
    const corner = pipe(at, vector.multiply(scale), vector.add(origin));
    for (let j = 0; j < scale ** 2; j++) {
      const to = pixelAt(vector.add(corner, idxToPos(j, scale)), dstWidth);
      if (copy) {
        dst.set(sprite.subarray(from, from + 4), to);
        continue;
      }
      for (let c = 0; c < 3; c++) {
        dst[to + c] = Math.round(
          byteAt(sprite, from + c) * a + byteAt(dst, to + c) * (1 - a)
        );
      }
      dst[to + 3] = Math.max(byteAt(dst, to + 3), byteAt(sprite, from + 3));
    }
  }
};
