import { tuple } from "niall-utils/core";

import { encOneOf, type EncodableType } from "../../encoding/index.ts";

// The structures which grow, and which a farm can sow.
export const plantTypes = tuple(
  "cactus",
  "tree",
  "mushroom",
  "fern",
  "spruce",
  "ice_crystal"
);
export const encPlantType = encOneOf(plantTypes);
export type PlantType = EncodableType<typeof encPlantType>;

// The structures which sprout by themselves.
export const sproutTypes = tuple("obsidian", "sulfur_crystal");
export const encSproutType = encOneOf(sproutTypes);
export type SproutType = EncodableType<typeof encSproutType>;

// Every structure which grows.
export const growingTypes = tuple(...plantTypes, ...sproutTypes);
export const encGrowingType = encOneOf(growingTypes);
