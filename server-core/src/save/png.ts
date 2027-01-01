// A palette PNG, written without compression so that it needs nothing of the
// platform.
import type { Pos } from "@little-foundry/shared";

const SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
// The most one uncompressed block can hold.
const BLOCK_BYTES = 0xffff;
const ADLER_MOD = 65521;
// The most bytes which can be summed before the sums must be reduced.
const ADLER_RUN = 5552;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = Number(CRC_TABLE[(crc ^ byte) & 0xff]) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const adler32 = (bytes: Uint8Array): number => {
  let low = 1;
  let high = 0;
  for (let start = 0; start < bytes.length; start += ADLER_RUN) {
    for (const byte of bytes.subarray(start, start + ADLER_RUN)) {
      low += byte;
      high += low;
    }
    low %= ADLER_MOD;
    high %= ADLER_MOD;
  }
  return ((high << 16) | low) >>> 0;
};

// A zlib stream of blocks which are left as they are.
const stored = (bytes: Uint8Array): Uint8Array => {
  const blocks = Math.ceil(bytes.length / BLOCK_BYTES);
  // Two bytes of header, five before each block and four of checksum.
  const out = new Uint8Array(2 + 5 * blocks + bytes.length + 4);
  const view = new DataView(out.buffer);
  out.set([0x78, 0x01]);

  let at = 2;
  for (let start = 0; start < bytes.length; start += BLOCK_BYTES) {
    const block = bytes.subarray(start, start + BLOCK_BYTES);
    view.setUint8(at, start + BLOCK_BYTES >= bytes.length ? 1 : 0);
    view.setUint16(at + 1, block.length, true);
    view.setUint16(at + 3, ~block.length, true);
    out.set(block, at + 5);
    at += 5 + block.length;
  }
  view.setUint32(at, adler32(bytes));
  return out;
};

const chunk = (type: string, data: ArrayLike<number>): Uint8Array => {
  // Its length, type and data, then a checksum of the last two.
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(
    Array.from(type, letter => Number(letter.codePointAt(0))),
    4
  );
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};

const joined = (parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(
    parts.reduce((total, { length }) => total + length, 0)
  );
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/**
 * Encodes an image of `size`, whose pixels are row by row indices into
 * `palette`, a list of up to 256 `#rrggbb` colours.
 */
export const encodePng = (
  [width, height]: Pos,
  palette: readonly string[],
  pixels: Uint8Array
): Uint8Array<ArrayBuffer> => {
  // Each row starts with the filter it uses, which is none.
  const rows = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }
  const colours = palette.flatMap(colour =>
    [1, 3, 5].map(at => Number.parseInt(colour.slice(at, at + 2), 16))
  );
  // The size, then eight bits a pixel of a palette.
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, 3], 8);

  return joined([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("PLTE", colours),
    chunk("IDAT", stored(rows)),
    chunk("IEND", []),
  ]);
};
