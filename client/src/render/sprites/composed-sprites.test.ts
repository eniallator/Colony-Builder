import {
  unsafeColourName,
  unsafeLookName,
  type Look,
} from "@little-foundry/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { composedFrame, piecesOf, tintsOf } from "../../art/index.ts";
import type { Atlas } from "../atlas.ts";
import { atlasFor } from "./composed-sprites.ts";
import { atlasOf, spriteOf, TILE_SIZE } from "#test/render";

vi.mock("../../art/index.ts", () => ({
  composedFrame: vi.fn(),
  layerName: (_look: string, piece: string) => piece,
  piecesOf: vi.fn(),
  tintsOf: vi.fn(),
}));

const putImageData = vi.fn();
const drawImage = vi.fn();
const pixels = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4);
// One pixel which can be seen, on the third line.
const painted = pixels.slice();
painted.set([16, 32, 48, 255], TILE_SIZE * 2 * 4);

class FakeCanvas {
  width: number;
  height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  transferToImageBitmap() {
    return {};
  }
  getContext() {
    return {
      clearRect: vi.fn(),
      drawImage,
      getImageData: () => ({ data: pixels }),
      createImageData: () => ({ data: pixels.slice() }),
      putImageData,
    };
  }
}

const name = unsafeLookName("thing");
const look = { slots: [] };

// An atlas with one composed sprite, timed by the layer `worn`.
const atlasWith = (overlay?: string): Atlas => ({
  ...atlasOf({
    worn: spriteOf({ cells: [[0, 0]], frameSec: 0.5 }),
    hold_front: spriteOf({
      cells: [
        [0, 0],
        [1, 0],
      ],
      poses: [1, 0],
    }),
    shadow_small: spriteOf(),
    other: spriteOf(),
  }),
  composed: {
    looks: { [name]: look },
    sprites: {
      standing: { look: name, view: "down", overlay },
      unseen: { look: unsafeLookName("another"), view: "down" },
    },
  },
});

// A choice not asked for before, so nothing drawn for it is cached.
let choices = 0;
const chosen = (): Look => ({
  parts: {},
  colours: { [unsafeColourName("tint")]: String(choices++) },
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("OffscreenCanvas", FakeCanvas);
  vi.mocked(piecesOf).mockReturnValue(["worn"]);
  vi.mocked(tintsOf).mockReturnValue([["fixed", undefined]]);
  vi.mocked(composedFrame).mockReturnValue(painted);
});

describe("atlasFor", () => {
  it("is the atlas given for a sprite which isn't composed", () => {
    const atlas = atlasWith();

    expect(atlasFor(atlas, "other")).toBe(atlas);
  });

  it("draws each sprite of the look, and keeps the shadows", () => {
    const { sprites, composed } = atlasFor(atlasWith(), "standing", chosen());

    expect(new Set(sprites.keys())).toEqual(
      new Set(["shadow_small", "standing"])
    );
    expect(composed).toEqual({ looks: {}, sprites: {} });
    expect(sprites.get("standing")).toMatchObject({
      colour: "#102030",
      ground: 3,
      frameSec: 0.5,
    });
    expect(putImageData).toHaveBeenCalledOnce();
  });

  it("times an overlay by its own layer, posing the parts", () => {
    vi.mocked(composedFrame).mockReturnValue(pixels);

    const { sprites } = atlasFor(atlasWith("hold"), "standing", chosen());

    expect(sprites.get("standing")?.cells).toHaveLength(2);
    expect(vi.mocked(composedFrame).mock.calls.map(call => call[5])).toEqual([
      1, 0,
    ]);
  });

  it("reads the layers the atlas has", () => {
    atlasFor(atlasWith(), "standing", chosen());
    const layerOf = vi.mocked(composedFrame).mock.calls[0]?.[0];

    expect(layerOf?.("worn", 0)).toBe(pixels);
    expect(layerOf?.("missing", 0)).toBeUndefined();
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0);
  });

  it("draws a look once, until it changes", () => {
    const atlas = atlasWith();
    const first = atlasFor(atlas, "standing");

    expect(atlasFor(atlas, "standing")).toBe(first);
    expect(
      atlasFor(atlas, "standing", { parts: {}, colours: {} })
    ).toBeDefined();
  });

  it("leaves out a shadow with no picture", () => {
    const base = atlasWith();
    const atlas = {
      ...base,
      sprites: new Map([
        ...base.sprites,
        ["shadow_blank", spriteOf({ frames: [] })],
      ]),
    };

    const { sprites } = atlasFor(atlas, "standing", chosen());

    expect(sprites.has("shadow_blank")).toBe(false);
  });

  it("fails where there is no canvas to draw on", () => {
    vi.spyOn(FakeCanvas.prototype, "getContext").mockReturnValueOnce(
      null as unknown as ReturnType<FakeCanvas["getContext"]> // no-named-type: the fake's context has no type of its own
    );

    expect(() => atlasFor(atlasWith(), "standing", chosen())).toThrow(
      "No 2D context"
    );
  });

  it("fails for a look which the atlas lacks", () => {
    const atlas = atlasWith();

    expect(() => atlasFor(atlas, "unseen")).toThrow('no look "another"');
  });
});
