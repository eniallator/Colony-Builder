import { encPlayerId } from "@colony-builder/shared";
import { beforeEach, describe, expect, it } from "vitest";

import { hostSecret, playerIdFor } from "./identity.ts";

beforeEach(() => {
  localStorage.clear();
});

describe("hostSecret", () => {
  it("is 128 random bits, kept from then on", () => {
    const secret = hostSecret();

    expect(secret).toMatch(/^[\da-f]{32}$/);
    expect(hostSecret()).toBe(secret);
  });

  it("is another for another browser", () => {
    const first = hostSecret();
    localStorage.clear();

    expect(hostSecret()).not.toBe(first);
  });
});

describe("playerIdFor", () => {
  it("is kept for each place", () => {
    const id = playerIdFor("world:a");

    expect(encPlayerId.guard(id)).toBe(true);
    expect(playerIdFor("world:a")).toBe(id);
    expect(playerIdFor("server:a")).not.toBe(id);
  });

  it("replaces a stored id which is not one", () => {
    const id = playerIdFor("world:a");
    for (const key of Object.keys(localStorage)) {
      localStorage.setItem(key, "nobody");
    }

    expect(encPlayerId.guard(playerIdFor("world:a"))).toBe(true);
    expect(playerIdFor("world:a")).not.toBe(id);
  });
});
