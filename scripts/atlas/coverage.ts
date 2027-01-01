// Cross-checks the game's content against the atlas, so adding a tile, item or
// entity type to the game without art is flagged immediately.
//
// Imports the game's own registries, so there is no second list to keep in sync.

import { typedKeys, typedToEntries } from "niall-utils/data";

import { defaultClientConfig } from "../../client/src/config/defaults.ts";
import { PILE_SPRITE } from "../../client/src/render/sprites/pile-sprites.ts";
import { portSpriteNames } from "../../client/src/render/sprites/port-sprites.ts";
import { structureSprites } from "../../client/src/render/sprites/structure-sprites.ts";
import type {
  ColourName,
  LookName,
  PartName,
  SlotName,
} from "../../shared/src/atlas/look.ts";
import {
  allEntityTypes,
  buildingTiers,
  defaultWorldConfig,
  itemTypes,
  tiles,
} from "../../shared/src/index.ts";
import { COMPOSED } from "./sprites/composed.ts";

// A sprite the game needs, and the entry of its registry that needs it.
export interface Requirement {
  kind: "tile" | "item" | "entity" | "structure" | "port";
  id: string;
  sprite: string;
}

const { construction } = defaultWorldConfig.processing;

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
  const names = new Set([...spriteNames, ...Object.keys(COMPOSED.sprites)]);
  return REQUIRED_SPRITES.filter(({ sprite }) => !names.has(sprite));
};

// Every name in a look, as a path.
const pathsOf = (
  look: LookName,
  slots: readonly SlotName[],
  parts: Partial<Record<SlotName, Partial<Record<PartName, unknown>>>>,
  colours: readonly ColourName[]
): string[] => [
  ...slots.flatMap(slot => [
    `${look} slot ${slot}`,
    ...typedKeys(parts[slot] ?? {}).map(part => `${look} part ${slot}.${part}`),
  ]),
  ...colours.map(colour => `${look} colour ${colour}`),
];

// The names which only one of the atlas and the localisation has.
export const checkNames = (): { path: string; missingFrom: string }[] => {
  const drawn = new Set(
    typedToEntries(COMPOSED.looks).flatMap(([look, { slots }]) =>
      pathsOf(
        look,
        slots.map(({ name }) => name),
        Object.fromEntries(slots.map(({ name, parts }) => [name, parts])),
        [
          ...new Set(
            slots.flatMap(({ parts }) =>
              Object.values(parts).flatMap(part =>
                typedKeys(part.colours ?? {})
              )
            )
          ),
        ]
      )
    )
  );
  const named = new Set(
    typedToEntries(defaultClientConfig.localisation.looks).flatMap(
      ([look, { slots, parts, colours }]) =>
        pathsOf(look, typedKeys(slots), parts, typedKeys(colours))
    )
  );

  return [
    ...[...drawn.difference(named)].map(path => ({
      path,
      missingFrom: "the localisation",
    })),
    ...[...named.difference(drawn)].map(path => ({
      path,
      missingFrom: "the atlas",
    })),
  ];
};
