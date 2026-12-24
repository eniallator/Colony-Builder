import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { serveGame } from "./serve.ts";
import { opfsStorage } from "./storage.ts";

vi.mock("./serve.ts", () => ({ serveGame: vi.fn() }));
vi.mock("./storage.ts", () => ({ opfsStorage: vi.fn() }));

const storage = {
  read: () => Promise.resolve(undefined),
  write: () => Promise.resolve(),
};

beforeEach(() => {
  vi.resetModules();
  vi.mocked(serveGame).mockReset();
  vi.mocked(opfsStorage).mockReset().mockReturnValue(storage);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the worker", () => {
  it.each([
    [true, storage],
    [false, undefined],
  ])(
    "serves a game on its own scope, when its context is secure: %s",
    async (isSecureContext, saved) => {
      vi.stubGlobal("isSecureContext", isSecureContext);

      await import("./index.ts");

      expect(serveGame).toHaveBeenCalledExactlyOnceWith(self, saved);
    }
  );
});
