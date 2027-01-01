// Cross-checks the game's content against the atlas, so adding a tile, item or
// entity type to the game without art is flagged immediately.
//
// Imports the game's own registries, so there is no second list to keep in sync.

import { typedToEntries } from "niall-utils/data";

import { PILE_SPRITE } from "../../client/src/render/sprites/pile-sprites.ts";
import { portSpriteNames } from "../../client/src/render/sprites/port-sprites.ts";
import { structureSprites } from "../../client/src/render/sprites/structure-sprites.ts";
import {
  allEntityTypes,
  buildingTiers,
  defaultWorldConfig,
  hairStyles,
  hatStyles,
  itemTypes,
  legStyles,
  tiles,
  topStyles,
} from "../../shared/src/index.ts";

// A sprite the game needs, and the entry of its registry that needs it.
export interface Requirement {
  kind: "tile" | "item" | "entity" | "structure" | "port";
  id: string;
  sprite: string;
}

const { construction } = defaultWorldConfig.processing;

// A player is built from pieces, so needs one for every style there is.
const PLAYER_PARTS = [
  "head_skin",
  ...hairStyles
    .filter(style => style !== "bald")
    .map(style => `hair_${style}_hair`),
  // What colours each thing on a face.
  "face_glasses_fixed",
  "face_goggles_fixed",
  "face_beard_hair",
  "face_moustache_hair",
  ...hatStyles
    .filter(style => style !== "none")
    .map(style => `hat_${style}_fixed`),
  ...topStyles.map(style => `top_${style}_top`),
  ...legStyles.map(style => `legs_${style}_legs`),
].map(part => `player_part_${part}_down`);

// The sprite names the game needs.
const REQUIRED_SPRITES: Requirement[] = [
  ...tiles.map(tile => ({ kind: "tile" as const, id: tile, sprite: tile })),
  ...itemTypes.map(id => ({
    kind: "item" as const,
    id,
    sprite: `item_${id}`,
  })),
  // "item" entities render the item's own icon, and sites what they will be, so
  // neither needs a sprite. Piles don't face any way, and nor do buildings,
  // whose ports are drawn apart.
  ...allEntityTypes
    .filter(type => type !== "item" && type !== "site")
    .flatMap(type =>
      // A building needs a sprite for each tier.
      (construction[type] != null
        ? buildingTiers.map(tier => `${type}_${tier}`)
        : type === "player"
          ? PLAYER_PARTS
          : [type === "pile" ? PILE_SPRITE : `${type}_down`]
      ).map(sprite => ({ kind: "entity" as const, id: type, sprite }))
    ),
  ...portSpriteNames.map(sprite => ({
    kind: "port" as const,
    id: sprite,
    sprite,
  })),
  ...typedToEntries(structureSprites).flatMap(([id, sprites]) =>
    sprites.map(sprite => ({ kind: "structure" as const, id, sprite }))
  ),
];

// The sprites the game needs which `spriteNames` lacks.
export const checkCoverage = (
  spriteNames: readonly string[]
): Requirement[] => {
  const names = new Set(spriteNames);
  return REQUIRED_SPRITES.filter(({ sprite }) => !names.has(sprite));
};
