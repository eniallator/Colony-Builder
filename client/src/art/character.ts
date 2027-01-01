// A player's picture, stacked from the pieces the atlas holds of them.
import {
  colouredParts,
  type Appearance,
  type Facing,
  type Pos,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

import type { Atlas } from "../render/atlas.ts";
import { composeLayers, tinted, type Rgba } from "./layers.ts";

// What a player can be doing, each with its own frames.
export const characterAnimations = tuple("walk", "gather", "process");
export type CharacterAnimation = (typeof characterAnimations)[number];

// What may colour a layer of a piece: a part, or nothing.
export const layerTints = tuple(...colouredParts, "fixed");

// The pixels of one frame of a sprite, if there is such a sprite.
export type LayerOf = (name: string, frame: number) => Rgba | undefined;

export const partName = (piece: string, tint: string, dir: Facing): string =>
  `player_part_${piece}_${tint}_${dir}`;

/**
 * One frame of `animation` as `appearance` looks facing `dir`, `size` pixels
 * big. The body is on walk frame `pose` of its own.
 */
export const characterFrame = (
  layerOf: LayerOf,
  appearance: Appearance,
  animation: CharacterAnimation,
  dir: Facing,
  frame: number,
  pose: number,
  ink: Atlas["ink"],
  size: Pos
): Uint8ClampedArray => {
  const { hair, face, hat, top, legs, colours } = appearance;
  const { tintBase, outline, cut } = ink;
  const layersOf = (piece: string, index: number): Rgba[] =>
    layerTints.flatMap(tint => {
      const layer = layerOf(partName(piece, tint, dir), index);
      if (layer == null) return [];
      return [
        tint === "fixed" ? layer : tinted(layer, colours[tint], tintBase),
      ];
    });
  // Nothing is held or reached with while walking.
  const overlayOf = (side: "behind" | "front") =>
    animation === "walk" ? [] : layersOf(`${animation}_${side}`, frame);

  return composeLayers(
    size,
    {
      behind: overlayOf("behind"),
      body: [
        `legs_${legs}`,
        `top_${top}`,
        "head",
        `hair_${hair}`,
        `face_${face}`,
        `hat_${hat}`,
      ].flatMap(piece => layersOf(piece, pose)),
      front: overlayOf("front"),
    },
    outline,
    cut
  );
};
