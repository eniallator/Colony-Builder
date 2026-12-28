import { describe, expect, it } from "vitest";

import {
  encCharacter,
  encColour,
  encPlayerName,
  MAX_NAME_LENGTH,
} from "./character.ts";
import { testCharacter } from "#test/index";

describe("encColour", () => {
  it.each([
    ["#00ffa9", true],
    ["#00FFA9", false],
    ["#fff", false],
    ["red", false],
  ])("accepts %s: %s", (value, accepted) => {
    expect(encColour.guard(value)).toBe(accepted);
  });
});

describe("encPlayerName", () => {
  it.each([
    ["Ada", true],
    ["Zoë the_2nd-ish", true],
    ["a".repeat(MAX_NAME_LENGTH), true],
    ["a".repeat(MAX_NAME_LENGTH + 1), false],
    ["", false],
    [" Ada", false],
    ["Ada ", false],
    ["Ada  L", false],
    ["<b>", false],
    ["Ada\nL", false],
  ])("accepts %j: %s", (name, accepted) => {
    expect(encPlayerName.guard(name)).toBe(accepted);
  });
});

describe("encCharacter", () => {
  it("reads back what it wrote", () => {
    expect(encCharacter.decode(encCharacter.encode(testCharacter))).toEqual(
      testCharacter
    );
  });
});
