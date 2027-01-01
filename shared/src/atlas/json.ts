// What `atlas.json` holds.
import {
  isArrayOf,
  isInteger,
  isNumber,
  isObjectOf,
  isOneOf,
  isOptional,
  isRecordOf,
  isString,
  isTupleOf,
  type TypeFromGuard,
} from "deep-guards";
import { tuple } from "niall-utils/core";

import {
  encColourName,
  encLookName,
  encPartName,
  encSlotName,
} from "./look.ts";

const SPRITE_MODES = tuple("variants", "frames");
const isSpriteMode = isOneOf(...SPRITE_MODES);
export type SpriteMode = TypeFromGuard<typeof isSpriteMode>;

const isCell = isTupleOf(isInteger, isInteger);
export type Cell = TypeFromGuard<typeof isCell>;

const isSpriteJson = isObjectOf({
  // `variants`: interchangeable looks. `frames`: an animation (or one frame).
  mode: isSpriteMode,
  // Where each variant/frame sits in the sheet, as `[column, row]`.
  cells: isArrayOf(isCell),
  // Mean colour of the sprite, drawn instead of the texture when zoomed out.
  colour: isString,
  // Pixel line (from the top of the sprite) the sprite rests on.
  ground: isNumber,
  // How many tiles tall each frame is (1 when left out).
  rows: isOptional(isInteger),
  // How many tiles wide each frame is (1 when left out).
  cols: isOptional(isInteger),
  // How long each animation frame shows, in seconds.
  frameSec: isOptional(isNumber),
  // How many art pixels the animation moves per frame, for animations that
  // depict motion at a game speed. The frame time comes from that speed.
  stepPx: isOptional(isNumber),
  // How many art pixels the sprite stands above the ground, for surfaces
  // things ride on: whatever rides it is drawn that much higher.
  raise: isOptional(isNumber),
  // Which walk frame the body is on during each frame of an animation.
  poses: isOptional(isArrayOf(isInteger)),
});
export type SpriteJson = TypeFromGuard<typeof isSpriteJson>;

const isPartJson = isObjectOf({
  // The default of each colour which this part owns.
  colours: isOptional(isRecordOf(encColourName.guard, isString)),
});
export type PartJson = TypeFromGuard<typeof isPartJson>;

const isLookJson = isObjectOf({
  // In drawing order, bottom first.
  slots: isArrayOf(
    isObjectOf({
      name: encSlotName.guard,
      // The part used when none is chosen.
      default: encPartName.guard,
      parts: isRecordOf(encPartName.guard, isPartJson),
    })
  ),
});
export type LookJson = TypeFromGuard<typeof isLookJson>;

const isComposedSpriteJson = isObjectOf({
  // Which look it is drawn from, and which way it is seen.
  look: encLookName.guard,
  view: isString,
  // The layers drawn behind and in front of the slots, if any.
  overlay: isOptional(isString),
});
export type ComposedSpriteJson = TypeFromGuard<typeof isComposedSpriteJson>;

export const isAtlasJson = isObjectOf({
  tileSize: isInteger,
  columns: isInteger,
  // The grey which tints to exactly the chosen colour, the outline colour, and
  // the colour which clears what is under it.
  ink: isObjectOf({ tintBase: isInteger, outline: isString, cut: isString }),
  sprites: isRecordOf(isString, isSpriteJson),
  // Sprites which are put together from layers as they are drawn.
  composed: isObjectOf({
    looks: isRecordOf(encLookName.guard, isLookJson),
    sprites: isRecordOf(isString, isComposedSpriteJson),
  }),
});
export type AtlasJson = TypeFromGuard<typeof isAtlasJson>;

// The flat colour of a sprite, as `#rrggbb`, by its name.
export type FlatColours = (name: string) => string | undefined;

// The flat colours of a parsed `atlas.json`, if it is one.
export const flatColoursOf = (json: unknown): FlatColours | undefined =>
  isAtlasJson(json) ? name => json.sprites[name]?.colour : undefined;
