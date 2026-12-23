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
import { encConduitType } from "./structure/types.ts";

// The entities which are put down: what an item makes, and the buildings.
const placedEntityTypes = tuple("robot", "pile", ...buildingTypes);

export const encPlacedEntity = encObjectOf({
  domain: encExact("entity"),
  type: encOneOf(placedEntityTypes),
});
export type PlacedEntity = EncodableType<typeof encPlacedEntity>;

export const encPlacedStructure = encObjectOf({
  domain: encExact("structure"),
  type: encConduitType,
});
export type PlacedStructure = EncodableType<typeof encPlacedStructure>;

// A port goes on a building, which already stands.
export const encPlacedPort = encObjectOf({
  domain: encExact("port"),
  type: encPortKind,
});
export type PlacedPort = EncodableType<typeof encPlacedPort>;

export const encPlacedPump = encObjectOf({
  domain: encExact("pump"),
  type: encExact("pump"),
});
export type PlacedPump = EncodableType<typeof encPlacedPump>;

// The kind of thing which gets placed.
export const encPlacedKind = encUnionOf(
  encPlacedEntity,
  encPlacedStructure,
  encPlacedPort,
  encPlacedPump
);
export type PlacedKind = EncodableType<typeof encPlacedKind>;
