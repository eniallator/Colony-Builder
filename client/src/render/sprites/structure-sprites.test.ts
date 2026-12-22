import {
  conduitTypes,
  FACINGS,
  structureRegistry,
} from "@colony-builder/shared";
import { typedKeys } from "niall-utils/data";
import { describe, expect, it } from "vitest";

import {
  conduitBends,
  conduitSpriteName,
  conduitSpriteNames,
  structureSprites,
} from "./structure-sprites.ts";

describe.each(conduitTypes)("conduitSpriteName of a %s", type => {
  it.each(FACINGS)("names a straight one facing %s after it", facing => {
    expect(conduitSpriteName(type, facing)).toContain(facing);
    expect(conduitSpriteName(type, facing)).toContain(type);
    expect(conduitSpriteName(type, facing, null)).toBe(
      conduitSpriteName(type, facing)
    );
  });

  it.each(FACINGS)("names the turns of one facing %s apart", facing => {
    const names = [
      conduitSpriteName(type, facing),
      ...conduitBends.map(bend => conduitSpriteName(type, facing, bend)),
    ];

    expect(new Set(names).size).toBe(1 + conduitBends.length);
    for (const bend of conduitBends) {
      expect(conduitSpriteName(type, facing, bend)).toContain(bend);
    }
  });

  it("lists a different sprite for every facing and bend", () => {
    expect(new Set(conduitSpriteNames(type)).size).toBe(
      FACINGS.length * (1 + conduitBends.length)
    );
  });
});

describe("structureSprites", () => {
  it.each(typedKeys(structureRegistry))(
    "gives %s at least one sprite",
    type => {
      expect(structureSprites[type].length).toBeGreaterThan(0);
    }
  );
});
