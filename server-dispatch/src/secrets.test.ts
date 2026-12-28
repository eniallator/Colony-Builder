import { describe, expect, it } from "vitest";

import {
  CODE_ALPHABET,
  hashPassword,
  hashToken,
  isPassword,
  newCode,
  newToken,
} from "./secrets.ts";

describe("newCode", () => {
  it("is of the length asked for, from the alphabet", () => {
    const code = newCode(50);

    expect(code).toHaveLength(50);
    expect(code).toMatch(new RegExp(`^[${CODE_ALPHABET}]+$`));
  });
});

describe("newToken", () => {
  it("is 128 random bits, safe in an address", () => {
    const token = newToken();

    expect(Buffer.from(token, "base64url")).toHaveLength(16);
    expect(token).toMatch(/^[\w-]+$/);
    expect(newToken()).not.toBe(token);
  });
});

describe("hashToken", () => {
  it("is the same for the same token, and doesn't hold it", () => {
    expect(hashToken("token")).toBe(hashToken("token"));
    expect(hashToken("token")).not.toBe(hashToken("other"));
    expect(hashToken("token")).not.toContain("token");
  });
});

describe("passwords", () => {
  it("are known again from their hash", async () => {
    const hash = await hashPassword("password");

    await expect(isPassword("password", hash)).resolves.toBe(true);
    await expect(isPassword("other", hash)).resolves.toBe(false);
  });

  it("are salted", async () => {
    const [first, second] = await Promise.all([
      hashPassword("password"),
      hashPassword("password"),
    ]);

    expect(first).not.toBe(second);
  });
});
