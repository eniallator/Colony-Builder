// Non-gameplay sprites the renderer composes with others (shadows, later
// selection highlights, particles, ...).

import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import { blank, put, TILE } from "../core.ts";
import { still } from "./define.ts";

// Row the shadows' ellipses are centred on (pixel centre, so the line through
// it is CENTRE_ROW + 0.5). The renderer lines this line up with the ground line
// of whatever casts the shadow, so half the shadow shows below it.
const CENTRE_ROW = 13.5;

/** Soft ellipse of half-width and half-height `radii`. */
const ellipse = (radii: Pos) => {
  const s = blank();
  for (let i = 0; i < TILE ** 2; i++) {
    const at = idxToPos(i, TILE);
    const [dx, dy] = pipe(
      at,
      vector.sub([7.5, CENTRE_ROW]),
      vector.divide(radii)
    );
    if (dx ** 2 + dy ** 2 <= 1) put(s, at, "#000000", 70);
  }
  return s;
};

/** Soft contact shadow sprite. */
const shadow = (name: string, radii: Pos) =>
  // Its ground line is the middle of the ellipse, not its lowest pixel.
  still(name, ellipse(radii), { ground: CENTRE_ROW + 0.5 });

export const effects = [
  // Under players and robots.
  shadow("shadow", [5.5, 2]),
  // Under dropped items, which are smaller.
  shadow("shadow_small", [4, 2]),
];
