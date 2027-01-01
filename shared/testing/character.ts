import { typedFromEntries } from "niall-utils/data";

import {
  colouredParts,
  faceStyles,
  hairStyles,
  hatStyles,
  legStyles,
  topStyles,
  type Appearance,
  type Character,
} from "#src/world/entity/character";

/** Some character: the first of each style, in one colour. */
export const testCharacter: Character = {
  name: "Someone",
  appearance: {
    hair: hairStyles[0],
    face: faceStyles[0],
    hat: hatStyles[0],
    top: topStyles[0],
    legs: legStyles[0],
    colours: typedFromEntries<Appearance["colours"]>(
      colouredParts.map(part => [part, "#000000"])
    ),
  },
};
