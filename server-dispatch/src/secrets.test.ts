import {
  unsafeHostSecret,
  unsafeRawPassword,
  unsafeRawToken,
} from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import {
  CODE_ALPHABET,
  hashPassword,
  hashToken,
  isPassword,
  newCode,
  newToken,
  publicHostId,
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
    const token = unsafeRawToken("token");

    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(hashToken(unsafeRawToken("other")));
    expect(hashToken(token)).not.toContain(token);
  });
});

describe("publicHostId", () => {
  it("is the same for the same secret, and doesn't hold it", () => {
    const secret = unsafeHostSecret("secret");

    expect(publicHostId(secret)).toBe(publicHostId(secret));
    expect(publicHostId(secret)).not.toBe(
      publicHostId(unsafeHostSecret("other"))
    );
    expect(publicHostId(secret)).not.toContain(secret);
  });
});

describe("passwords", () => {
  const password = unsafeRawPassword("password");

  it("are known again from their hash", async () => {
    const hash = await hashPassword(password);

    await expect(isPassword(password, hash)).resolves.toBe(true);
    await expect(isPassword(unsafeRawPassword("other"), hash)).resolves.toBe(
      false
    );
  });

  it("are salted", async () => {
    const [first, second] = await Promise.all([
      hashPassword(password),
      hashPassword(password),
    ]);

    expect(first).not.toBe(second);
  });
});
