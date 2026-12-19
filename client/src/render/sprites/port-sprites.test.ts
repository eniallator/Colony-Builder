import {
  buildingTiers,
  FACINGS,
  turnedFacing,
  type Pos,
} from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import {
  portSpriteName,
  portSpriteNames,
  portSpriteOf,
} from "./port-sprites.ts";

describe("portSpriteNames", () => {
  it("has a different name for each tier and kind of port facing each way", () => {
    expect(new Set(portSpriteNames).size).toBe(
      buildingTiers.length * 2 * FACINGS.length
    );
    for (const tier of buildingTiers) {
      for (const facing of FACINGS) {
        expect(portSpriteNames).toContain(
          portSpriteName(tier, "input", facing)
        );
        expect(portSpriteNames).toContain(
          portSpriteName(tier, "output", facing)
        );
      }
    }
  });
});

describe("portSpriteOf", () => {
  const inside: Pos = [3.5, 4.5];
  const [tier] = buildingTiers;

  it.each(FACINGS)(
    "shows an input at the %s of its building as items going the other way",
    side => {
      expect(portSpriteOf(tier, { kind: "input", side, inside })).toBe(
        portSpriteName(tier, "input", turnedFacing(side, 2))
      );
    }
  );

  it.each(FACINGS)(
    "shows an output at the %s of its building as items going that way",
    side => {
      expect(portSpriteOf(tier, { kind: "output", side, inside })).toBe(
        portSpriteName(tier, "output", side)
      );
    }
  );
});
