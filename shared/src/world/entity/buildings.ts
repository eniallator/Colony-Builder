import { tuple } from "niall-utils/core";

import { encOneOf, type EncodableType } from "../../encoding/index.ts";

// The types of entity which are built, each from a site.
export const buildingTypes = tuple(
  "carpenter",
  "loom",
  "machinist",
  "smeltery",
  "blacksmith",
  "farm"
);
export const encBuildingType = encOneOf(buildingTypes);
export type BuildingType = EncodableType<typeof encBuildingType>;

// The tiers a building comes in, lowest first: each is above those before it.
export const buildingTiers = tuple("wood", "stone", "steel", "futuristic");
export const encBuildingTier = encOneOf(buildingTiers);
export type BuildingTier = EncodableType<typeof encBuildingTier>;
