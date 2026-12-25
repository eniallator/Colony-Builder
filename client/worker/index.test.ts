import { expect, it, vi } from "vitest";

import { serveGame } from "./serve.ts";

const { storage } = vi.hoisted(() => ({
  storage: {
    read: () => Promise.resolve(undefined),
    write: () => Promise.resolve(),
  },
}));
vi.mock("./serve.ts", () => ({ serveGame: vi.fn() }));
vi.mock("./storage.ts", () => ({ indexedDbStorage: () => storage }));

it("serves a saved game on the worker's own scope", async () => {
  await import("./index.ts");

  expect(serveGame).toHaveBeenCalledExactlyOnceWith(self, storage);
});
