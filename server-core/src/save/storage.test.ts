import { describe, expect, it } from "vitest";

import { memoryStorage } from "./storage.ts";

describe("memoryStorage", () => {
  it("reads nothing for a file which was never written", async () => {
    await expect(memoryStorage().read("a.data")).resolves.toBeUndefined();
  });

  it("reads back what was last written", async () => {
    const storage = memoryStorage();

    await storage.write(new Map([["a.data", Uint8Array.of(1)]]));
    await storage.write(new Map([["a.data", Uint8Array.of(2)]]));

    await expect(storage.read("a.data")).resolves.toEqual(Uint8Array.of(2));
  });
});
