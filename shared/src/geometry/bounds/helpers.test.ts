import { describe, expect, it } from "vitest";

import type { Pos } from "../pos.ts";
import { boundsOverlap, posToCornerPos, tilesCovered } from "./helpers.ts";
import { unsafeBounds } from "./types.ts";

const square = unsafeBounds([1, 1]);

describe("posToCornerPos", () => {
  it("gives the top left of bounds centred on a position", () => {
    expect(posToCornerPos([5, 5], unsafeBounds([2, 4]))).toEqual([4, 3]);
  });
});

describe("tilesCovered", () => {
  it("lists every tile reached into, row by row", () => {
    expect(tilesCovered([1, 0.5], square)).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it("is one tile for bounds which fill it", () => {
    expect(tilesCovered([0.5, 0.5], square)).toEqual([[0, 0]]);
  });
});

describe("boundsOverlap", () => {
  it.each<[Pos, boolean]>([
    [[0.5, 0.5], true],
    [[1, 0], false],
    [[0, 3], false],
  ])("says whether a square at %o shares area with one at 0", (at, shares) => {
    expect(boundsOverlap([0, 0], square, at, square)).toBe(shares);
  });
});
