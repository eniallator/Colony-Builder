// Art built from layers of RGBA pixels, tinted and outlined as they are stacked.
import { idxToPos, posToIdx, type Pos } from "@little-foundry/shared";
import { typedRange } from "niall-utils/data";
import { parseHexChannels } from "niall-utils/ui";
import { vector } from "vectyped/functional";

export type Rgba = Uint8Array | Uint8ClampedArray;

// The layers of one picture, by how they are stacked.
export interface Stack {
  behind: readonly Rgba[];
  body: readonly Rgba[];
  front: readonly Rgba[];
}

const STEPS: readonly Pos[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const alphaAt = (image: Rgba, idx: number): number =>
  Number(image[idx * 4 + 3]);

/**
 * A greyscale layer in `colour`: the grey `base` becomes the colour itself,
 * darker greys shade it towards black and lighter ones towards white.
 */
export const tinted = (
  layer: Rgba,
  colour: string,
  base: number
): Uint8ClampedArray => {
  const channels = parseHexChannels(colour);
  return Uint8ClampedArray.from(layer, (value, i) => {
    const channel = i % 4;
    if (channel === 3) return value;
    const full = Number(channels[channel]);
    return value <= base
      ? (full * value) / base
      : full + ((255 - full) * (value - base)) / (255 - base);
  });
};

/**
 * Copies the visible pixels of `layer` over `image`, clearing it instead
 * wherever they are the `cut` colour.
 */
const overlay = (
  image: Uint8ClampedArray,
  layer: Rgba,
  cut?: Uint8ClampedArray
): void => {
  for (let i = 0; i < layer.length / 4; i++) {
    if (alphaAt(layer, i) === 0) continue;
    if (cut?.every((channel, c) => layer[i * 4 + c] === channel) === true) {
      image.fill(0, i * 4, i * 4 + 4);
    } else image.set(layer.subarray(i * 4, i * 4 + 4), i * 4);
  }
};

// Draws `layer` over `image`, outlined wherever the image is clear around it.
const drawOutlined = (
  image: Uint8ClampedArray,
  layer: Uint8ClampedArray,
  [width, height]: Pos,
  outline: string
): void => {
  const ink = parseHexChannels(outline);
  for (const i of typedRange(width * height)) {
    if (alphaAt(image, i) > 0 || alphaAt(layer, i) > 0) continue;
    const pos = idxToPos(i, width);
    const touches = STEPS.some(step => {
      const next = vector.add(pos, step);
      return (
        vector.inBounds(next, [width, height], 0) &&
        alphaAt(layer, posToIdx(next, width)) > 0
      );
    });
    if (touches) image.set(ink, i * 4);
  }
  overlay(image, layer);
};

/**
 * One picture of `size` from its layers, each part of the stack outlined: the
 * body's outline covers what is behind it, and the front's only clear pixels.
 * A pixel in the `cut` colour clears the layers of its part which are under it.
 */
export const composeLayers = (
  size: Pos,
  { behind, body, front }: Stack,
  outline: string,
  cut: string
): Uint8ClampedArray => {
  const blank = () => new Uint8ClampedArray(size[0] * size[1] * 4);
  const cutChannels = Uint8ClampedArray.from(parseHexChannels(cut));
  const merged = (layers: readonly Rgba[]) => {
    const image = blank();
    for (const layer of layers) overlay(image, layer, cutChannels);
    return image;
  };

  const image = blank();
  drawOutlined(image, merged(behind), size, outline);
  const solid = blank();
  drawOutlined(solid, merged(body), size, outline);
  overlay(image, solid);
  drawOutlined(image, merged(front), size, outline);
  return image;
};
