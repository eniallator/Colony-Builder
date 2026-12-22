import { describe, expect, it } from "vitest";

import { byChance } from "./chance.ts";

describe("byChance", () => {
  const first = { chance: 0.25 };
  const second = { chance: 0.5 };
  const options = [first, second];

  it.each([
    [0, first],
    [0.2, first],
    [0.25, second],
    [0.7, second],
  ])("picks the one a roll of %s lands in", (roll, option) => {
    expect(byChance(options, roll)).toBe(option);
  });

  it("picks none for a roll past them all", () => {
    expect(byChance(options, 0.75)).toBeUndefined();
  });

  it("picks none of no options", () => {
    expect(byChance<typeof first>([], 0)).toBeUndefined();
  });
});
