import { FACINGS, type Appearance } from "@colony-builder/shared";
import { testCharacter } from "@colony-builder/shared/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { characterFrame, partName } from "../../art/character.ts";
import type { Atlas, AtlasSprite } from "../atlas.ts";
import { lookAtlas } from "./character-sprites.ts";
import { atlasOf, spriteOf } from "#test/render";

vi.mock(import("../../art/character.ts"), async importOriginal => ({
  ...(await importOriginal()),
  characterFrame: vi.fn(),
}));

// A frame two pixels square, with `pixels` of one colour along its top row.
const painted = (rgba: number[], pixels = 1) => {
  const frame = new Uint8ClampedArray(16);
  for (let i = 0; i < pixels; i++) frame.set(rgba, i * 4);
  return frame;
};

const RED = [255, 0, 0, 255];

const fakeContext = () => ({
  clearRect: vi.fn(),
  drawImage: vi.fn(),
  getImageData: vi.fn(() => ({ data: painted(RED) })),
  createImageData: vi.fn(() => ({ data: new Uint8ClampedArray(16) })),
  putImageData: vi.fn(),
});
const bitmap = {} as ImageBitmap;

class FakeCanvas {
  getContext() {
    return fakeContext();
  }
  transferToImageBitmap() {
    return bitmap;
  }
}

// Each test has its own look, as looks already drawn are kept.
let looks = 0;
const newLook = (): Appearance => ({
  ...testCharacter.appearance,
  colours: {
    ...testCharacter.appearance.colours,
    hair: `#${String(looks++).padStart(6, "0")}`,
  },
});

const piece = (overrides: Partial<AtlasSprite> = {}) =>
  spriteOf({
    cells: [
      [0, 0],
      [1, 0],
    ],
    frames: [{} as ImageBitmap, {} as ImageBitmap],
    frameSec: 0.5,
    ...overrides,
  });

const shadow = spriteOf({ frames: [{} as ImageBitmap] });
const withParts = (extra: Record<string, AtlasSprite> = {}): Atlas => ({
  ...atlasOf({
    shadow,
    ...Object.fromEntries(
      FACINGS.flatMap(dir => [
        [partName("head", "skin", dir), piece()],
        [partName("gather_front", "fixed", dir), piece({ poses: [1, 0] })],
        [partName("process_behind", "skin", dir), piece({ poses: [0, 0] })],
      ])
    ),
    ...extra,
  }),
  tileSize: 2,
});

beforeEach(() => {
  vi.stubGlobal("OffscreenCanvas", FakeCanvas);
  vi.mocked(characterFrame)
    .mockReset()
    .mockImplementation(() => painted(RED));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("lookAtlas", () => {
  it("has every player animation facing every way, and the shadow", () => {
    const atlas = lookAtlas(withParts(), newLook());

    expect([...atlas.sprites.keys()].sort()).toEqual(
      [
        "shadow",
        ...FACINGS.flatMap(dir => [
          `player_${dir}`,
          `player_gather_${dir}`,
          `player_process_${dir}`,
        ]),
      ].sort()
    );
    expect(atlas.sheet).toBe(bitmap);
  });

  it("gives each frame of each sprite a cell of its own", () => {
    const atlas = lookAtlas(withParts(), newLook());

    const cells = [...atlas.sprites.values()].flatMap(sprite =>
      sprite.cells.map(String)
    );
    expect(new Set(cells).size).toBe(cells.length);
  });

  it("composes each frame on the pose its animation gives", () => {
    const appearance = newLook();
    const source = withParts();

    lookAtlas(source, appearance);

    const posesOf = (animation: string) =>
      vi
        .mocked(characterFrame)
        .mock.calls.filter(
          ([, , drawn, dir]) => drawn === animation && dir === FACINGS[0]
        )
        .map(([, , , , frame, pose]) => [frame, pose]);
    // Walking, a frame is its own pose.
    expect(posesOf("walk")).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(posesOf("gather")).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(characterFrame).toHaveBeenCalledWith(
      expect.any(Function),
      appearance,
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      source.ink,
      [2, 2]
    );
  });

  it("reads a piece's pixels from its bitmap, if the atlas has it", () => {
    lookAtlas(withParts(), newLook());
    const [layerOf] = vi.mocked(characterFrame).mock.calls[0] ?? [];

    expect(layerOf?.(partName("head", "skin", "up"), 0)).toEqual(painted(RED));
    expect(layerOf?.(partName("head", "skin", "up"), 2)).toBeUndefined();
    expect(layerOf?.("missing", 0)).toBeUndefined();
  });

  it("times a sprite as its pieces are timed", () => {
    const atlas = lookAtlas(withParts(), newLook());

    expect(atlas.sprites.get("player_down")?.frameSec).toBe(0.5);
  });

  it("leaves the timing out where the pieces have none", () => {
    const untimed = piece();
    delete untimed.frameSec;

    const atlas = lookAtlas(
      withParts({ [partName("head", "skin", "down")]: untimed }),
      newLook()
    );

    expect(atlas.sprites.get("player_down")).not.toHaveProperty("frameSec");
  });

  it("takes its zoomed out colour and ground line from what is drawn", () => {
    vi.mocked(characterFrame).mockImplementation((...[, , , , frame]) =>
      frame === 0 ? painted(RED) : painted([0, 0, 255, 255])
    );

    const sprite = lookAtlas(withParts(), newLook()).sprites.get("player_down");

    expect(sprite?.colour).toBe("#800080");
    // Only the top row is painted.
    expect(sprite?.ground).toBe(1);
  });

  it("has a colour even where nothing is drawn", () => {
    vi.mocked(characterFrame).mockImplementation(() => painted(RED, 0));

    const sprite = lookAtlas(withParts(), newLook()).sprites.get("player_down");

    expect(sprite?.colour).toBe("#000000");
    expect(sprite?.ground).toBe(0);
  });

  it("is empty of players without their pieces", () => {
    const atlas = lookAtlas(atlasOf({}), newLook());

    expect(atlas.sprites.size).toBe(0);
  });

  it("is drawn once for each look", () => {
    const source = withParts();
    const appearance = newLook();

    const first = lookAtlas(source, appearance);

    expect(lookAtlas(source, { ...appearance })).toBe(first);
    expect(lookAtlas(source, newLook())).not.toBe(first);
  });

  it("fails where there is no canvas to draw on", () => {
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext() {
          return null;
        }
      }
    );

    expect(() => lookAtlas(withParts(), newLook())).toThrow("No 2D context");
  });
});
