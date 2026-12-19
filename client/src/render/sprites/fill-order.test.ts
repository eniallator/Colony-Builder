import { type Pos } from "@colony-builder/shared";
import { vector } from "vectyped/functional";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CHUNK_PX, spriteFillOrder } from "./fill-order.ts";
import { atlasOf, spriteOf } from "#test/render";

describe("spriteFillOrder", () => {
  // Which pixels of the frame being read have anything drawn in them.
  let drawn: (at: Pos) => boolean = () => true;
  const drawImage = vi.fn();
  const getContext = vi.fn<() => object | null>();

  beforeEach(() => {
    drawn = () => true;
    drawImage.mockReset();
    getContext.mockReset().mockReturnValue({
      drawImage,
      getImageData: (_x: number, _y: number, width: number, height: number) => {
        const data = new Uint8ClampedArray(width * height * 4);
        for (let i = 0; i < width * height; i++) {
          if (drawn([i % width, Math.floor(i / width)])) data[i * 4 + 3] = 255;
        }
        return { data };
      },
    });
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = getContext;
      }
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const atlas = atlasOf({});
  const { tileSize } = atlas;
  // Each order is remembered, so every read needs a seed of its own.
  let seeds = 0;
  const order = (cols = 1, rows = 1, seed = ++seeds) =>
    spriteFillOrder(atlas, spriteOf({ cols, rows }), [1, 2], seed);

  const names = (chunks: Pos[]) => chunks.map(chunk => chunk.join());
  const beside = (a: Pos, b: Pos) => vector.sqrDistTo(a, b) === 1;

  it("reads the sprite's cell, as big as the sprite is", () => {
    order(2, 3);

    expect(drawImage).toHaveBeenCalledExactlyOnceWith(
      atlas.sheet,
      tileSize,
      2 * tileSize,
      2 * tileSize,
      3 * tileSize,
      0,
      0,
      2 * tileSize,
      3 * tileSize
    );
  });

  it("takes a sprite which names no size to be one tile", () => {
    const chunks = spriteFillOrder(atlas, spriteOf(), [1, 2], ++seeds);

    expect(chunks).toHaveLength((tileSize / CHUNK_PX) ** 2);
  });

  it.each([
    [1, 1],
    [3, 3],
    [1, 2],
    [4, 2],
  ])("fills every chunk once, %i by %i tiles", (cols, rows) => {
    const chunks = order(cols, rows);

    const expected = (cols * rows * tileSize ** 2) / CHUNK_PX ** 2;
    expect(chunks).toHaveLength(expected);
    expect(new Set(names(chunks)).size).toBe(expected);
  });

  it("starts on the outline, then only grows from what is filled", () => {
    const chunks = order(2, 2);
    const last = vector.sub([2 * tileSize, 2 * tileSize], CHUNK_PX);
    const [maxX, maxY] = vector.divide(last, CHUNK_PX);
    const onOutline = ([x, y]: Pos) =>
      x === 0 || y === 0 || x === maxX || y === maxY;

    chunks.forEach((chunk, i) => {
      expect(
        onOutline(chunk) || chunks.slice(0, i).some(from => beside(from, chunk))
      ).toBe(true);
    });
    expect(chunks[0] != null && onOutline(chunks[0])).toBe(true);
  });

  it("fills mostly from the outside first", () => {
    const chunks = order(3, 3);
    const middle: Pos = vector.divide(
      [3 * tileSize, 3 * tileSize],
      2 * CHUNK_PX
    );
    const meanDist = (part: Pos[]) =>
      part.reduce((sum, chunk) => sum + vector.distTo(chunk, middle), 0) /
      part.length;

    const half = chunks.length / 2;
    expect(meanDist(chunks.slice(0, half))).toBeGreaterThan(
      meanDist(chunks.slice(half))
    );
  });

  it("leaves out chunks with nothing drawn in them", () => {
    drawn = ([x]) => x < CHUNK_PX + 1;

    expect(new Set(order().map(([x]) => x))).toEqual(new Set([0, 1]));
  });

  it("fills nothing of a sprite with nothing drawn", () => {
    drawn = () => false;

    expect(order()).toEqual([]);
  });

  it("copes with a single chunk", () => {
    drawn = ([x, y]) => x === 0 && y === 0;

    expect(order()).toEqual([[0, 0]]);
  });

  it("orders by the seed, the same each time", () => {
    const seed = ++seeds;
    const first = order(3, 3, seed);

    expect(order(3, 3, seed)).toBe(first);
    expect(getContext).toHaveBeenCalledOnce();
    expect(names(order(3, 3))).not.toEqual(names(first));
  });

  it("throws where there is no context to read with", () => {
    getContext.mockReturnValue(null);

    expect(() => order()).toThrow();
  });
});
