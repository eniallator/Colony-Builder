import { flatColoursOf } from "@little-foundry/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadColours } from "./colours.ts";

vi.mock(import("@little-foundry/shared"), async importOriginal => ({
  ...(await importOriginal()),
  flatColoursOf: vi.fn(),
}));

const colours = () => undefined;
const atlas = { name: "atlas" };
const fetchStub = vi.fn();

beforeEach(() => {
  vi.mocked(flatColoursOf).mockReset().mockReturnValue(colours);
  fetchStub.mockReset().mockResolvedValue({
    json: () => Promise.resolve(atlas),
  });
  vi.stubGlobal("fetch", fetchStub);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loadColours", () => {
  it("takes the colours of the atlas beside the worker", async () => {
    await expect(loadColours()).resolves.toBe(colours);

    expect(fetchStub).toHaveBeenCalledExactlyOnceWith(
      new URL("textures/atlas.json", self.location.href)
    );
    expect(flatColoursOf).toHaveBeenCalledExactlyOnceWith(atlas);
  });

  it("logs a failure to get it, and asks after no atlas", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("offline");
    fetchStub.mockRejectedValue(error);

    await loadColours();

    expect(log).toHaveBeenCalledWith(error);
    expect(vi.mocked(flatColoursOf).mock.calls[0]?.[0] ?? null).toBeNull();
  });
});
