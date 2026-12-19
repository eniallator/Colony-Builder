import { raise } from "niall-utils/core";

import { getDataConfig } from "../../../config/index.ts";
import type { Pos } from "../../../geometry/pos.ts";
import { moveItems } from "../../../item/inventory.ts";
import type { Inventory } from "../../../item/types.ts";
import { getRecipe } from "../../../process/recipes.ts";
import type { World } from "../../index.ts";
import type { EntityId, StoreComponents } from "../types.ts";

/**
 * Puts a site at `position`, waiting for what it takes to build `result`. What
 * it takes is moved to it out of `from`, as far as that holds it, which is
 * needed unless the building takes nothing.
 */
export const createSite = (
  world: World,
  position: Pos,
  result: StoreComponents["result"],
  from?: Inventory
): EntityId => {
  const { entities, processing } = getDataConfig();
  const { recipe } =
    processing.construction.get(result.type) ??
    raise(new Error(`A ${result.type} can't be built`));

  const { inputs } = getRecipe(recipe);
  // Just what it is built from.
  const inventory: Inventory = {
    items: {},
    types: inputs.map(input => input.type),
    limits: {
      type: "perItem",
      maxPerItem: new Map(inputs.map(input => [input.type, input.count])),
      showEmpty: true,
    },
    readonly: true,
  };
  if (inputs.length > 0) {
    moveItems(
      from ?? raise(new Error(`A ${result.type} site needs what it takes`)),
      inventory,
      inputs
    );
  }

  return world.entities.spawn({
    type: "site",
    position,
    bounds: entities.bounds[result.type],
    inventory,
    process: { type: "queued", recipe },
    result,
  });
};
