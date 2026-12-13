import { describe, expect, it } from "vitest";

import { isPos } from "./pos.ts";

describe("isPos", () => {
  it("accepts a pair of numbers", () => {
    expect(isPos([0, 0])).toBe(true);
    expect(isPos([-1.5, 2])).toBe(true);
  });

  it("rejects any other length", () => {
    expect(isPos([])).toBe(false);
    expect(isPos([0])).toBe(false);
    expect(isPos([0, 0, 0])).toBe(false);
  });

  it("rejects anything which is not a pair of numbers", () => {
    expect(isPos(["0", 0])).toBe(false);
    expect(isPos([0, undefined])).toBe(false);
    expect(isPos({ 0: 0, 1: 0, length: 2 })).toBe(false);
    expect(isPos(null)).toBe(false);
  });
});
