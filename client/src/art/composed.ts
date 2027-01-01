// A sprite put together from the layers the atlas holds of each of its parts.
import {
  encColour,
  type ColourName,
  type ComposedSpriteJson,
  type Look,
  type LookJson,
  type LookName,
  type Pos,
} from "@little-foundry/shared";
import { typedToEntries } from "niall-utils/data";

import type { Atlas } from "../render/atlas.ts";
import { composeLayers, tinted, type Rgba } from "./layers.ts";

// The pixels of one frame of a sprite, if there is such a sprite.
export type LayerOf = (name: string, frame: number) => Rgba | undefined;

// The layer which keeps its own colours.
const FIXED = "fixed";

export const layerName = (
  look: LookName,
  piece: string,
  colour: ColourName | typeof FIXED,
  view: string
): string => `composed_${look}_${piece}_${colour}_${view}`;

// The part in each slot, as chosen, or else the slot's default.
const partsOf = ({ slots }: LookJson, chosen: Look) =>
  slots.map(({ name, default: fallback, parts }) => {
    const picked = chosen.parts[name];
    const part =
      picked != null && Object.hasOwn(parts, picked) ? picked : fallback;
    return { piece: `${name}_${part}`, json: parts[part], parts };
  });

/**
 * Each colour of `look`, by name: as chosen, or else the default of the part
 * which owns it.
 */
export const coloursOf = (
  look: LookJson,
  chosen: Look
): Record<ColourName, string> => {
  const parts = partsOf(look, chosen);
  const defaults = [
    // So that a colour which no chosen part owns still has a default.
    ...parts.flatMap(part => Object.values(part.parts)),
    ...parts.map(({ json }) => json),
  ].reduce<Record<ColourName, string>>(
    (colours, part) => ({ ...colours, ...part?.colours }),
    {}
  );
  return typedToEntries(chosen.colours).reduce(
    (colours, [name, colour]) =>
      encColour.guard(colour) ? { ...colours, [name]: colour } : colours,
    defaults
  );
};

// The names of the layers a piece may have, each with the colour to tint it.
export const tintsOf = (
  look: LookJson,
  chosen: Look
): [name: ColourName | typeof FIXED, colour: string | undefined][] => [
  ...typedToEntries(coloursOf(look, chosen)),
  [FIXED, undefined],
];

// The pieces of the chosen parts, in drawing order.
export const piecesOf = (look: LookJson, chosen: Look): string[] =>
  partsOf(look, chosen).map(({ piece }) => piece);

/**
 * One frame of `sprite` with what is `chosen`, `size` pixels big. The parts are
 * on frame `pose` of their own.
 */
export const composedFrame = (
  layerOf: LayerOf,
  look: LookJson,
  { look: lookName, view, overlay }: ComposedSpriteJson,
  chosen: Look,
  frame: number,
  pose: number,
  { tintBase, outline, cut }: Atlas["ink"],
  size: Pos
): Uint8ClampedArray => {
  const tints = tintsOf(look, chosen);
  const layersOf = (piece: string, index: number): Rgba[] =>
    tints.flatMap(([name, colour]) => {
      const layer = layerOf(layerName(lookName, piece, name, view), index);
      if (layer == null) return [];
      return [colour == null ? layer : tinted(layer, colour, tintBase)];
    });
  const overlayOf = (side: "behind" | "front") =>
    overlay == null ? [] : layersOf(`${overlay}_${side}`, frame);

  return composeLayers(
    size,
    {
      behind: overlayOf("behind"),
      body: piecesOf(look, chosen).flatMap(piece => layersOf(piece, pose)),
      front: overlayOf("front"),
    },
    outline,
    cut
  );
};
