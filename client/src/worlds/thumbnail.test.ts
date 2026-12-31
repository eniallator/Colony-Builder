import { THUMBNAIL_PATH } from "@colony-builder/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { databaseOf } from "../../worker/protocol.ts";
import { readSaved } from "../../worker/storage.ts";
import { thumbnailUrl } from "./thumbnail.ts";

vi.mock("../../worker/storage.ts", () => ({ readSaved: vi.fn() }));

beforeEach(() => {
  vi.mocked(readSaved).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("thumbnailUrl", () => {
  it("gives the world's saved picture as a URL", async () => {
    vi.mocked(readSaved).mockResolvedValue(Uint8Array.of(0, 128, 255));

    await expect(thumbnailUrl("a")).resolves.toBe(
      `data:image/png;base64,${btoa("\u0000\u0080\u00ff")}`
    );
    expect(readSaved).toHaveBeenCalledExactlyOnceWith(
      databaseOf("a"),
      THUMBNAIL_PATH
    );
  });

  it("gives nothing for a world without one", async () => {
    await expect(thumbnailUrl("a")).resolves.toBeUndefined();
  });

  it("gives nothing, and says why, when it can't be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("blocked");
    vi.mocked(readSaved).mockRejectedValue(error);

    await expect(thumbnailUrl("a")).resolves.toBeFalsy();
    expect(log).toHaveBeenCalledWith(error);
  });
});
