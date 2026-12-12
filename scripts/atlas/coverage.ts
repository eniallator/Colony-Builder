// Cross-checks the game's content against the atlas, so adding a tile, item or
// entity type to the game without art is flagged immediately.
//
// Imports the game's own registries, so there is no second list to keep in sync.

import { typedKeys, typedToEntries } from "niall-utils/data";

import { PILE_SPRITE } from "../../client/src/render/sprites/pile-sprites.ts";
import { structureSprites } from "../../client/src/render/sprites/structure-sprites.ts";
import { allEntityTypes, itemRegistry, tiles } from "../../shared/src/index.ts";

/** A sprite the game needs, and the entry of its registry that needs it. */
export interface Requirement {
  kind: "tile" | "item" | "entity" | "structure";
  id: string;
  sprite: string;
}

/** The sprite names the game needs. */
const REQUIRED_SPRITES: Requirement[] = [
  ...tiles.map(tile => ({ kind: "tile" as const, id: tile, sprite: tile })),
  ...typedKeys(itemRegistry).map(id => ({
    kind: "item" as const,
    id,
    sprite: `item_${id}`,
  })),
  // "item" entities render the item's own icon, and sites what they will be, so
  // neither needs a sprite. Piles don't face any way.
  ...allEntityTypes
    .filter(type => type !== "item" && type !== "site")
    .flatMap(type =>
      (type === "pile" ? [PILE_SPRITE] : [`${type}_down`]).map(sprite => ({
        kind: "entity" as const,
        id: type,
        sprite,
      }))
    ),
  ...typedToEntries(structureSprites).flatMap(([id, sprites]) =>
    sprites.map(sprite => ({ kind: "structure" as const, id, sprite }))
  ),
];

/** The sprites the game needs which `spriteNames` lacks. */
export const checkCoverage = (
  spriteNames: readonly string[]
): Requirement[] => {
  const names = new Set(spriteNames);
  return REQUIRED_SPRITES.filter(({ sprite }) => !names.has(sprite));
};
