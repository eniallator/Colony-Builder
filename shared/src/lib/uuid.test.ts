import { describe, expect, it } from "vitest";

import { uuidV7 } from "./uuid.ts";

describe("uuidV7", () => {
  it("is laid out as a version 7 UUID", () => {
    expect(uuidV7()).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/
    );
  });

  it("starts with the time it is made", () => {
    const now = 0x0123456789ab;

    expect(uuidV7(now).startsWith("01234567-89ab-7")).toBe(true);
  });

  it("differs from one made at the same time", () => {
    expect(uuidV7(0)).not.toBe(uuidV7(0));
  });
});
