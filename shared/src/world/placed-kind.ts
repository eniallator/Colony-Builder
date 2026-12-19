import { tuple } from "niall-utils/core";

import {
  encExact,
  encObjectOf,
  encOneOf,
  encUnionOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encPortKind } from "../process/types.ts";
import { buildingTypes } from "./entity/buildings.ts";
import { encStructureType } from "./structure/types.ts";

// The entities which are put down: what an item makes, and the buildings.
const placedEntityTypes = tuple("robot", "pile", ...buildingTypes);

// The kind of thing which gets placed.
export const encPlacedKind = encUnionOf(
  encObjectOf({
    domain: encExact("entity"),
    type: encOneOf(placedEntityTypes),
  }),
  encObjectOf({ domain: encExact("structure"), type: encStructureType }),
  // A port goes on a building, which already stands.
  encObjectOf({ domain: encExact("port"), type: encPortKind })
);
export type PlacedKind = EncodableType<typeof encPlacedKind>;
