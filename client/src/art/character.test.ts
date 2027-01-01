import type { Appearance } from "@colony-builder/shared";
import { testCharacter } from "@colony-builder/shared/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  characterFrame,
  layerTints,
  partName,
  type LayerOf,
} from "./character.ts";
import { composeLayers, tinted } from "./layers.ts";

vi.mock("./layers.ts", () => ({
  composeLayers: vi.fn(),
  tinted: vi.fn(),
}));

const { appearance } = testCharacter;
const ink = { tintBase: 7, outline: "#010203", cut: "#040506" };

// A layer for every sprite name, which says which it is.
const layers = new Map<string, Uint8ClampedArray>();
const layerNamed = (name: string, frame: number) => {
  const key = `${name}@${frame}`;
  const layer = layers.get(key) ?? new Uint8ClampedArray(4);
  layers.set(key, layer);
  return layer;
};

const composed = (
  animation: "walk" | "gather",
  layerOf: LayerOf = layerNamed,
  look: Appearance = appearance
) => {
  characterFrame(layerOf, look, animation, "up", 3, 1, ink, [1, 1]);
  const [size, stack, outline, cut] =
    vi.mocked(composeLayers).mock.lastCall ?? expect.fail("Nothing composed");
  return { size, stack, outline, cut };
};

const layersFor = (piece: string, frame: number) =>
  layerTints.map(tint => layerNamed(partName(piece, tint, "up"), frame));

beforeEach(() => {
  layers.clear();
  vi.mocked(composeLayers).mockReset();
  vi.mocked(tinted)
    .mockReset()
    .mockImplementation(layer => new Uint8ClampedArray(layer));
});

describe("partName", () => {
  it("names a layer of a piece facing one way", () => {
    expect(partName("head", "skin", "left")).toBe("player_part_head_skin_left");
  });
});

describe("characterFrame", () => {
  it("composes at the size and with the colours given", () => {
    const { size, outline, cut } = composed("walk");

    expect(size).toEqual([1, 1]);
    expect(outline).toBe(ink.outline);
    expect(cut).toBe(ink.cut);
  });

  it("stacks the chosen legs, top, head, hair, face and hat on their pose", () => {
    const { legs, top, hair, face, hat } = appearance;

    const { stack } = composed("walk");

    expect(stack.body).toEqual(
      [
        `legs_${legs}`,
        `top_${top}`,
        "head",
        `hair_${hair}`,
        `face_${face}`,
        `hat_${hat}`,
      ].flatMap(piece => layersFor(piece, 1))
    );
  });

  it("tints each part's layer in the colour chosen for it", () => {
    const colours = { ...appearance.colours, eyes: "#abcdef" };

    composed("walk", layerNamed, { ...appearance, colours });

    expect(tinted).toHaveBeenCalledWith(
      layerNamed(partName("head", "eyes", "up"), 1),
      colours.eyes,
      ink.tintBase
    );
  });

  it("leaves the fixed layers as they are", () => {
    composed("walk");

    const fixed = layerNamed(partName("head", "fixed", "up"), 1);
    expect(
      vi.mocked(tinted).mock.calls.some(([layer]) => layer === fixed)
    ).toBe(false);
  });

  it("holds nothing while walking", () => {
    const { stack } = composed("walk");

    expect([...stack.behind, ...stack.front]).toEqual([]);
  });

  it("stacks what is held behind and in front, on its own frame", () => {
    const { stack } = composed("gather");

    expect(stack.behind).toEqual(layersFor("gather_behind", 3));
    expect(stack.front).toEqual(layersFor("gather_front", 3));
  });

  it("goes without the layers there are no sprites for", () => {
    const { stack } = composed("gather", () => undefined);

    expect(stack).toEqual({ behind: [], body: [], front: [] });
  });
});
