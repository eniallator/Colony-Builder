import { describe, expect, it } from "vitest";

import type { Pos } from "../../geometry/index.ts";
import { packPos, unpackPos } from "./pack.ts";

describe("packPos / unpackPos", () => {
  const bits = 8;

  it.each<[Pos]>([[[0, 0]], [[-3, 7]], [[-128, 127]], [[127, -128]]])(
    "round-trips %o",
    pos => {
      expect(unpackPos(packPos(pos, bits), bits)).toEqual(pos);
    }
  );

  it("packs different positions differently", () => {
    expect(packPos([1, 0], bits)).not.toBe(packPos([0, 1], bits));
  });
});
