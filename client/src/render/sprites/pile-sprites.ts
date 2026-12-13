import type { EntityType } from "@colony-builder/shared";
import type { Vector } from "vectyped/classes";

/** The sprite a pile draws as. It never shows what it holds. */
export const PILE_SPRITE = "pile";

/** How many tiles wide a pile's flat square is, zoomed out. */
const FLAT_PILE_TILES = 0.5;

/**
 * Where something which covers whole tiles stands, when centred on `centre` and
 * `height` tiles tall, and how many tiles it draws to each tile of its art.
 */
export const stanceOf = (
  type: EntityType,
  centre: Vector<2>,
  height: number,
  textured: boolean
) => {
  // Its art covers its tiles. Zoomed out a pile is an opaque square, so a
  // smaller one, leaving the ground in view round it.
  const tiles = type === "pile" && !textured ? FLAT_PILE_TILES : 1;
  // Centred on its tiles, so standing on its own bottom edge.
  return { foot: centre.copy().add([0, (height * tiles) / 2]), tiles };
};
