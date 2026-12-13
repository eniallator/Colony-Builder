import { typedFromEntries } from "niall-utils/data";
import { Vector } from "vectyped/classes";

import { TILE_BOUNDS } from "#src/geometry/bounds/helpers";
import {
  allEntityTypes,
  optionalComponentNames,
  type Components,
  type OptionalComponentName,
} from "#src/world/entity/types";

// Built from the list of optional components, so a new one needs no change here.
const noOptionals = typedFromEntries<Pick<Components, OptionalComponentName>>(
  optionalComponentNames.map(name => [name, undefined])
);

/**
 * A full set of an entity's components: the first entity type at the origin,
 * with none of the optional components, apart from any in `overrides`.
 */
export const entityComponents = (
  overrides?: Partial<Components>
): Components => ({
  type: allEntityTypes[0],
  position: Vector.zero(2),
  bounds: TILE_BOUNDS,
  ...noOptionals,
  ...overrides,
});
