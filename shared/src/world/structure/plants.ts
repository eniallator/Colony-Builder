import { tuple } from "niall-utils/core";

import { encOneOf, type EncodableType } from "../../encoding/index.ts";

// The structures which grow, and which a farm can sow.
export const plantTypes = tuple("cactus", "tree", "mushroom", "fern");
export const encPlantType = encOneOf(plantTypes);
export type PlantType = EncodableType<typeof encPlantType>;
