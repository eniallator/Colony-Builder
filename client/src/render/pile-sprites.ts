import type { Vector } from "vectyped";

/** The sprite a pile draws as. It never shows what it holds. */
export const PILE_SPRITE = "pile";

/** How many tiles wide a pile's flat square is, zoomed out. */
const FLAT_PILE_TILES = 0.5;

/** Where a pile centred on `centre` stands, and how many tiles wide it draws. */
export const pileStance = (centre: Vector<2>, textured: boolean) => {
  // Its art covers its tile. Zoomed out it's an opaque square, so a smaller
  // one, leaving the ground in view round it.
  const tiles = textured ? 1 : FLAT_PILE_TILES;
  // Centred on the tile, so standing on its own bottom edge.
  return { foot: centre.copy().add([0, tiles / 2]), tiles };
};
