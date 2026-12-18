import { tuple } from "niall-utils/core";

import { encOneOf, type EncodableType } from "../../encoding/index.ts";

// The types of entity which are built, each from a site.
export const buildingTypes = tuple("carpenter", "loom", "machinist");
export const encBuildingType = encOneOf(buildingTypes);
export type BuildingType = EncodableType<typeof encBuildingType>;
