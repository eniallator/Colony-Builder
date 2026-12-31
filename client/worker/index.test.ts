import { expect, it, vi } from "vitest";

import { loadColours } from "./colours.ts";
import { databaseOf } from "./protocol.ts";
import { serveGame } from "./serve.ts";
import { indexedDbStorage } from "./storage.ts";

vi.mock("./colours.ts", () => ({ loadColours: vi.fn() }));
vi.mock("./serve.ts", () => ({ serveGame: vi.fn() }));
vi.mock("./storage.ts", () => ({ indexedDbStorage: vi.fn() }));

it("serves games on the worker's own scope, each world saved apart", async () => {
  await import("./index.ts");

  expect(serveGame).toHaveBeenCalledExactlyOnceWith(
    self,
    expect.any(Function),
    loadColours
  );
  vi.mocked(serveGame).mock.calls[0]?.[1]("world");
  expect(indexedDbStorage).toHaveBeenCalledExactlyOnceWith(databaseOf("world"));
});
