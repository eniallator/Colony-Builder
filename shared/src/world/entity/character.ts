import { tuple } from "niall-utils/core";

import {
  encMatch,
  encObjectOf,
  encOneOf,
  encRecordOf,
  type EncodableType,
} from "../../encoding/index.ts";

export const hairStyles = tuple(
  "short",
  "bald",
  "ponytail",
  "bun",
  "mohawk",
  "pigtails",
  "afro"
);
export type HairStyle = (typeof hairStyles)[number];

// What is worn on the head, if anything.
export const hatStyles = tuple("none", "straw", "hard_hat", "beanie", "cap");
export type HatStyle = (typeof hatStyles)[number];

// What is worn or grown on the face, if anything.
export const faceStyles = tuple(
  "none",
  "glasses",
  "goggles",
  "beard",
  "moustache"
);
export type FaceStyle = (typeof faceStyles)[number];

export const topStyles = tuple(
  "apron",
  "overalls",
  "coat",
  "waistcoat",
  "hi_vis",
  "scarf"
);
export type TopStyle = (typeof topStyles)[number];

export const legStyles = tuple("trousers", "shorts", "skirt", "long_skirt");
export type LegStyle = (typeof legStyles)[number];

// The parts of a character which can be any colour.
export const colouredParts = tuple("skin", "eyes", "hair", "top", "legs");
export type ColouredPart = (typeof colouredParts)[number];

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

export const encAppearance = encObjectOf({
  hair: encOneOf(hairStyles),
  face: encOneOf(faceStyles),
  hat: encOneOf(hatStyles),
  top: encOneOf(topStyles),
  legs: encOneOf(legStyles),
  colours: encRecordOf(encOneOf(colouredParts), encColour),
});
export type Appearance = EncodableType<typeof encAppearance>;

// What a player chooses about themselves.
export const encCharacter = encObjectOf({
  name: encPlayerName,
  appearance: encAppearance,
});
export type Character = EncodableType<typeof encCharacter>;
