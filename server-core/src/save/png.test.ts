import { describe, expect, it } from "vitest";

import { encodePng } from "./png.ts";

const readU32 = (bytes: Uint8Array, at: number) =>
  new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0);

// A bit at a time, to check the encoder's table against.
const crcOf = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const adlerOf = (bytes: Uint8Array) => {
  let low = 1;
  let high = 0;
  for (const byte of bytes) {
    low = (low + byte) % 65521;
    high = (high + low) % 65521;
  }
  return ((high << 16) | low) >>> 0;
};

// The type and data of each chunk, checking each one's checksum.
const chunksOf = (png: Uint8Array): [string, Uint8Array][] => {
  const chunks: [string, Uint8Array][] = [];
  for (let at = 8; at < png.length;) {
    const length = readU32(png, at);
    const body = png.subarray(at + 4, at + 8 + length);
    expect(readU32(png, at + 8 + length)).toBe(crcOf(body));
    chunks.push([
      String.fromCharCode(...body.subarray(0, 4)),
      body.subarray(4),
    ]);
    at += 12 + length;
  }
  return chunks;
};

// What a zlib stream of uncompressed blocks holds, checking its checksum.
const storedIn = (stream: Uint8Array) => {
  const bytes: number[] = [];
  let at = 2;
  let isLast = false;
  while (!isLast) {
    isLast = stream[at] === 1;
    const length = (stream[at + 1] ?? 0) | ((stream[at + 2] ?? 0) << 8);
    const inverse = (stream[at + 3] ?? 0) | ((stream[at + 4] ?? 0) << 8);
    expect(inverse).toBe(length ^ 0xffff);
    for (const byte of stream.subarray(at + 5, at + 5 + length)) {
      bytes.push(byte);
    }
    at += 5 + length;
  }
  const data = Uint8Array.from(bytes);
  expect(readU32(stream, at)).toBe(adlerOf(data));
  return data;
};

describe("encodePng", () => {
  it.each([
    ["one block", 3, 2],
    ["more than one block", 300, 300],
  ])("encodes an image of %s", (_, width, height) => {
    const pixels = Uint8Array.from(
      { length: width * height },
      (_unused, i) => i % 2
    );

    const chunks = chunksOf(
      encodePng([width, height], ["#010203", "#a0b0c0"], pixels)
    );

    expect(chunks.map(([type]) => type)).toEqual([
      "IHDR",
      "PLTE",
      "IDAT",
      "IEND",
    ]);
    const [header, palette, data] = chunks.map(([, body]) => body);
    const empty = new Uint8Array(8);
    expect([readU32(header ?? empty, 0), readU32(header ?? empty, 4)]).toEqual([
      width,
      height,
    ]);
    expect([...(palette ?? [])]).toEqual([1, 2, 3, 160, 176, 192]);
    const rows = storedIn(data ?? empty);
    expect(rows).toHaveLength((width + 1) * height);
    expect([...rows.subarray(0, 3)]).toEqual([0, 0, 1]);
  });
});
