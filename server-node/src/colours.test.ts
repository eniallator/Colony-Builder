import { readFile } from "node:fs/promises";
import { flatColoursOf } from "@colony-builder/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadColours } from "./colours.ts";

vi.mock("node:fs/promises", () => ({ readFile: vi.fn() }));
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  flatColoursOf: vi.fn(),
}));

const colours = () => undefined;
const atlas = { name: "atlas" };

beforeEach(() => {
  vi.mocked(flatColoursOf).mockReset().mockReturnValue(colours);
  vi.mocked(readFile).mockReset().mockResolvedValue(JSON.stringify(atlas));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loadColours", () => {
  it("takes the colours of the generated atlas", async () => {
    await expect(loadColours()).resolves.toBe(colours);

    const [url] = vi.mocked(readFile).mock.calls[0] ?? [];
    expect(url instanceof URL && url.pathname).toMatch(
      /textures\/atlas\.json$/
    );
    expect(flatColoursOf).toHaveBeenCalledExactlyOnceWith(atlas);
  });

  it("logs a failure to get it, and asks after no atlas", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("no atlas");
    vi.mocked(readFile).mockRejectedValue(error);

    await loadColours();

    expect(log).toHaveBeenCalledWith(error);
    expect(vi.mocked(flatColoursOf).mock.calls[0]?.[0] ?? null).toBeNull();
  });
});
