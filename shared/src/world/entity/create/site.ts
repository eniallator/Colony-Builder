import { raise } from "niall-utils/core";
import type { Vector } from "vectyped/classes";

import { getDataConfig } from "../../../config/index.ts";
import { getRecipe } from "../../../process/recipes.ts";
import type { World } from "../../index.ts";
import type { EntityId, StoreComponents } from "../types.ts";

/** Puts a site at `position`, waiting for what it takes to build `result`. */
export const createSite = (
  world: World,
  position: Vector<2>,
  result: StoreComponents["result"]
): EntityId => {
  const { entities, processing } = getDataConfig();
  const { recipe } =
    processing.construction.get(result.type) ??
    raise(new Error(`A ${result.type} can't be built`));

  const { inputs } = getRecipe(recipe);

  return world.entities.spawn({
    type: "site",
    position,
    bounds: entities.bounds[result.type],
    // Just what it is built from.
    inventory: {
      items: {},
      types: inputs.map(input => input.type),
      max: new Map(inputs.map(input => [input.type, input.count])),
      showEmpty: true,
    },
    process: { type: "queued", recipe },
    result,
  });
};
