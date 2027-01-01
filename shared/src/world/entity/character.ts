import { encLook } from "../../atlas/look.ts";
import {
  encMatch,
  encObjectOf,
  type EncodableType,
} from "../../encoding/index.ts";

// A colour as `#rrggbb`.
export const encColour = encMatch(/^#[\da-f]{6}$/, "u8");

export const MAX_NAME_LENGTH = 20;
// Letters, numbers, `_` and `-`, with single spaces between them.
export const encPlayerName = encMatch(
  new RegExp(
    `^(?=.{1,${MAX_NAME_LENGTH}}$)[\\p{L}\\p{N}_-]+( [\\p{L}\\p{N}_-]+)*$`,
    "u"
  ),
  "u8"
);

// What a player chooses about themselves.
export const encCharacter = encObjectOf({ name: encPlayerName, look: encLook });
export type Character = EncodableType<typeof encCharacter>;
