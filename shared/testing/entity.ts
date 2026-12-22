import { mapFilter } from "niall-utils";
import { typedFromEntries } from "niall-utils/data";

import { TILE_BOUNDS } from "#src/geometry/bounds/helpers";
import type { Inventory } from "#src/item/types";
import {
  allEntityTypes,
  componentNames,
  isRequiredComponentName,
  type Components,
  type RequiredComponentName,
} from "#src/world/entity/types";
import type { World } from "#src/world/world";

// Built from the list of optional components, so a new one needs no change here.
const noOptionals = typedFromEntries<Omit<Components, RequiredComponentName>>(
  mapFilter(componentNames, name =>
    isRequiredComponentName(name) ? null : [name, undefined]
  )
);

// What each item lying on the ground holds.
export const droppedItems = (world: World): Inventory[] =>
  [...world.entities.query("canPickup")].map(id =>
    world.entities.get(id, "inventory")
  );

/**
 * A full set of an entity's components: the first entity type at the origin,
 * with none of the optional components, apart from any in `overrides`.
 */
export const entityComponents = (
  overrides?: Partial<Components>
): Components => ({
  type: allEntityTypes[0],
  position: [0, 0],
  bounds: TILE_BOUNDS,
  ...noOptionals,
  ...overrides,
});
