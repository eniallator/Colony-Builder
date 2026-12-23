import {
  FACINGS,
  type ConduitType,
  type Facing,
  type StructureType,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

// The ways the head of a conduit can turn.
export const conduitBends = tuple("clockwise", "anticlockwise");
export type ConduitBend = (typeof conduitBends)[number];

// The sprite a conduit facing `facing` is drawn with, with its `bend` if it has
// one.
export const conduitSpriteName = (
  type: ConduitType,
  facing: Facing,
  bend: ConduitBend | null = null
): string =>
  bend == null ? `${type}_${facing}` : `${type}_${facing}_turning_${bend}`;

export const conduitSpriteNames = (type: ConduitType): string[] =>
  FACINGS.flatMap(facing => [
    conduitSpriteName(type, facing),
    ...conduitBends.map(bend => conduitSpriteName(type, facing, bend)),
  ]);

// The sprite a pump facing `facing` is drawn with.
export const pumpSpriteName = (facing: Facing): string => `pump_${facing}`;

/**
 * Every sprite each structure type is drawn with. Each plant has one sprite
 * holding several interchangeable looks (variants), picked per structure by
 * where it stands.
 */
export const structureSprites = {
  bones: ["bones"],
  cactus: ["cactus"],
  conveyor: conduitSpriteNames("conveyor"),
  dry_scrub: ["dry_scrub"],
  fern: ["fern"],
  ice_crystal: ["ice_crystal"],
  mushroom: ["mushroom"],
  obsidian: ["obsidian"],
  pipe: conduitSpriteNames("pipe"),
  pump: FACINGS.map(pumpSpriteName),
  spruce: ["spruce"],
  sulfur_crystal: ["sulfur_crystal"],
  tree: ["tree"],
} as const satisfies Record<StructureType, readonly string[]>;
