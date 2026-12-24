import { describe, expect, it } from "vitest";

import { encPos, idxToPos, posToIdx, type Pos } from "./pos.ts";

describe("idxToPos and posToIdx", () => {
  const width = 3;

  it("count along each row before moving to the next", () => {
    expect(idxToPos(0, width)).toEqual([0, 0]);
    expect(idxToPos(width - 1, width)).toEqual([width - 1, 0]);
    expect(idxToPos(width, width)).toEqual([0, 1]);
    expect(posToIdx([1, 2], width)).toBe(2 * width + 1);
  });

  it("can be called with the data last", () => {
    expect(idxToPos(width)(width + 1)).toEqual([1, 1]);
    expect(posToIdx(width)([1, 1])).toBe(width + 1);
  });

  it("are inverses", () => {
    const positions: Pos[] = [
      [0, 0],
      [width - 1, 0],
      [1, 4],
    ];
    for (const pos of positions) {
      expect(idxToPos(posToIdx(pos, width), width)).toEqual(pos);
    }
  });
});

describe("encPos", () => {
  const { guard } = encPos;

  it("accepts a pair of numbers", () => {
    expect(guard([0, 0])).toBe(true);
    expect(guard([-1.5, 2])).toBe(true);
  });

  it("rejects any other length", () => {
    expect(guard([])).toBe(false);
    expect(guard([0])).toBe(false);
    expect(guard([0, 0, 0])).toBe(false);
  });

  it("rejects anything which is not a pair of numbers", () => {
    expect(guard(["0", 0])).toBe(false);
    expect(guard([0, undefined])).toBe(false);
    expect(guard({ 0: 0, 1: 0, length: 2 })).toBe(false);
    expect(guard(null)).toBe(false);
  });

  it("round-trips a position exactly", () => {
    expect(encPos.decode(encPos.encode([-1.1, 2.5]))).toEqual([-1.1, 2.5]);
  });
});
