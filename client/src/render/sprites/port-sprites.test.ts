import {
  FACINGS,
  facingToVec,
  portsOf,
  unsafeBounds,
  type Pos,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";
import { describe, expect, it, vi } from "vitest";

import {
  portSpriteName,
  portSpriteNames,
  portSpritesOf,
} from "./port-sprites.ts";

vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  portsOf: vi.fn(),
}));

describe("portSpriteNames", () => {
  it("has a different name for each kind of port facing each way", () => {
    expect(new Set(portSpriteNames).size).toBe(2 * FACINGS.length);
    for (const facing of FACINGS) {
      expect(portSpriteNames).toContain(portSpriteName("input", facing));
      expect(portSpriteNames).toContain(portSpriteName("output", facing));
    }
  });
});

describe("portSpritesOf", () => {
  const position: Pos = [10, 20];
  const bounds = unsafeBounds([2, 2]);
  const input: Pos = [1, 2];
  const output: Pos = [5, 6];

  it.each(FACINGS)("covers the building's own tiles facing %s", facing => {
    vi.mocked(portsOf).mockReturnValue({ input, output });

    const sprites = portSpritesOf(position, bounds, facing);

    expect(portsOf).toHaveBeenCalledWith(position, bounds, facing);
    expect(sprites).toEqual([
      { name: portSpriteName("input", facing), centre: input },
      {
        name: portSpriteName("output", facing),
        centre: vector.sub(output, facingToVec[facing]),
      },
    ]);
  });
});
