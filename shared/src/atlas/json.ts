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

export const isAtlasJson = isObjectOf({
  tileSize: isInteger,
  columns: isInteger,
  // The grey which tints to exactly the chosen colour, the outline colour, and
  // the colour which clears what is under it.
  ink: isObjectOf({ tintBase: isInteger, outline: isString, cut: isString }),
  sprites: isRecordOf(isString, isSpriteJson),
});
export type AtlasJson = TypeFromGuard<typeof isAtlasJson>;

// The flat colour of a sprite, as `#rrggbb`, by its name.
export type FlatColours = (name: string) => string | undefined;

// The flat colours of a parsed `atlas.json`, if it is one.
export const flatColoursOf = (json: unknown): FlatColours | undefined =>
  isAtlasJson(json) ? name => json.sprites[name]?.colour : undefined;
