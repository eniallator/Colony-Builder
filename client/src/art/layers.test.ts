import { describe, expect, it } from "vitest";

import { composeLayers, tinted, type Stack } from "./layers.ts";

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const INK = [0, 0, 255, 255];
const CLEAR = [0, 0, 0, 0];

// A row of pixels, as a layer.
const row = (...pixels: number[][]) => new Uint8ClampedArray(pixels.flat());

const composed = (stack: Partial<Stack>, width = 5) =>
  composeLayers(
    [width, 1],
    { behind: [], body: [], front: [], ...stack },
    "#0000ff",
    "#ff00ff"
  );

describe("tinted", () => {
  const BASE = 100;
  const grey = (value: number) => row([value, value, value, 255]);

  it.each([
    ["the colour itself at the base grey", BASE, [40, 80, 120]],
    ["half way to black at half the base", BASE / 2, [20, 40, 60]],
    ["white at the lightest grey", 255, [255, 255, 255]],
    ["black at the darkest", 0, [0, 0, 0]],
  ])("is %s", (_, value, expected) => {
    expect([...tinted(grey(value), "#285078", BASE)]).toEqual([
      ...expected,
      255,
    ]);
  });

  it("leaves how see-through a pixel is", () => {
    expect(tinted(row([BASE, BASE, BASE, 7]), "#285078", BASE)[3]).toBe(7);
  });

  it("does not change the layer it is given", () => {
    const layer = grey(BASE);

    tinted(layer, "#285078", BASE);

    expect(layer).toEqual(grey(BASE));
  });
});

describe("composeLayers", () => {
  it("outlines what is drawn, only where it touches", () => {
    const body = [row(CLEAR, CLEAR, RED, CLEAR, CLEAR)];

    expect(composed({ body })).toEqual(row(CLEAR, INK, RED, INK, CLEAR));
  });

  it("outlines the layers of a part as one shape", () => {
    const body = [
      row(CLEAR, RED, CLEAR, CLEAR, CLEAR),
      row(CLEAR, CLEAR, GREEN, CLEAR, CLEAR),
    ];

    expect(composed({ body })).toEqual(row(INK, RED, GREEN, INK, CLEAR));
  });

  it("puts a later layer of a part over an earlier one", () => {
    const body = [row(RED), row(GREEN)];

    expect(composed({ body }, 1)).toEqual(row(GREEN));
  });

  it("covers what is behind with the body and its outline", () => {
    const behind = [row(RED, RED, RED, CLEAR, CLEAR)];
    const body = [row(CLEAR, CLEAR, CLEAR, GREEN, CLEAR)];

    expect(composed({ behind, body })).toEqual(row(RED, RED, INK, GREEN, INK));
  });

  it("does not let the front's outline cover the body", () => {
    const body = [row(GREEN, GREEN, CLEAR, CLEAR, CLEAR)];
    const front = [row(CLEAR, CLEAR, CLEAR, RED, CLEAR)];

    expect(composed({ body, front })).toEqual(row(GREEN, GREEN, INK, RED, INK));
  });

  it("does not wrap the outline round to the next row", () => {
    const body = [row(CLEAR, RED, CLEAR, CLEAR)];

    expect(
      composeLayers(
        [2, 2],
        { behind: [], body, front: [] },
        "#0000ff",
        "#ff00ff"
      )
    ).toEqual(row(INK, RED, CLEAR, INK));
  });

  it("clears what is under a pixel of the cut colour", () => {
    const body = [row(RED, GREEN), row([255, 0, 255, 255], CLEAR)];

    expect(composed({ body }, 2)).toEqual(row(INK, GREEN));
  });

  it("draws over a cut from a later layer", () => {
    const body = [row([255, 0, 255, 255]), row(GREEN)];

    expect(composed({ body }, 1)).toEqual(row(GREEN));
  });
});
