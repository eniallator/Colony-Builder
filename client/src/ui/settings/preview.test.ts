import { testCharacter } from "@colony-builder/shared/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getAtlas } from "../../render/atlas.ts";
import { atlasFor } from "../../render/sprites/index.ts";
import { COLUMNS, paintPreview } from "./preview.ts";
import { atlasOf, spriteOf } from "#test/render";

vi.mock("../../render/atlas.ts", () => ({ getAtlas: vi.fn() }));
vi.mock("../../render/sprites/index.ts", () => ({ atlasFor: vi.fn() }));

const { look: chosen } = testCharacter;
const atlas = atlasOf({});
const drawImage = vi.fn();
const canvasWith = (context: unknown) => {
  const canvas = document.createElement("canvas");
  vi.spyOn(canvas, "getContext").mockReturnValue(
    context as CanvasRenderingContext2D | null
  );
  return canvas;
};

// The look, with a sprite for one facing only.
const look = atlasOf({ player_down: spriteOf({ cells: [[1, 2]] }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAtlas).mockReturnValue(atlas);
  vi.mocked(atlasFor).mockReturnValue(look);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("paintPreview", () => {
  it("draws the look chosen, a tile to each facing", () => {
    const canvas = canvasWith({ drawImage });

    paintPreview(canvas, chosen);

    expect(atlasFor).toHaveBeenCalledExactlyOnceWith(
      atlas,
      "player_down",
      chosen
    );
    const size = look.tileSize;
    // Four ways to face.
    const rows = Math.ceil(4 / COLUMNS);
    expect([canvas.width, canvas.height]).toEqual([
      COLUMNS * size,
      rows * size,
    ]);
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(
      look.sheet,
      size,
      2 * size,
      size,
      size,
      0,
      0,
      size,
      size
    );
  });

  it("draws only the ways asked for, as wide as they need", () => {
    const canvas = canvasWith({ drawImage });

    paintPreview(canvas, chosen, ["down"]);

    expect([canvas.width, canvas.height]).toEqual([
      look.tileSize,
      look.tileSize,
    ]);
    expect(drawImage).toHaveBeenCalledOnce();
  });

  it("waits for the atlas to load", () => {
    const frames = vi.fn();
    vi.stubGlobal("requestAnimationFrame", frames);
    vi.mocked(getAtlas).mockReturnValueOnce(undefined);

    paintPreview(canvasWith({ drawImage }), chosen);
    expect(drawImage).not.toHaveBeenCalled();

    const [retry] = frames.mock.calls[0] as [FrameRequestCallback];
    retry(0);
    expect(drawImage).toHaveBeenCalledOnce();
  });

  it("fails where there is no canvas to draw on", () => {
    expect(() => {
      paintPreview(canvasWith(null), chosen);
    }).toThrow("No 2D context");
  });
});
