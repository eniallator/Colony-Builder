import {
  addItemToInventory,
  dropInventory,
  getDataConfig,
  getRecipe,
  moveItems,
  type DismantlingProcess,
  type EntityId,
  type Inventory,
  type World,
} from "@colony-builder/shared";

import { collect } from "../task/helpers.ts";
import type { EntityParams } from "../task/types.ts";

/**
 * Takes `processor` apart once its dismantling is done. Whoever finishes gets
 * everything: what it holds, what its work under way took, what it was built
 * from and what founded it.
 */
export const finishDismantling = (
  world: World,
  processor: EntityId,
  process: DismantlingProcess,
  worker: EntityParams
): void => {
  const { construction } = getDataConfig().processing;
  const position = world.entities.get(processor, "position");
  const type = world.entities.get(processor, "type");
  const result = world.entities.optGet(processor, "result");
  const built = result?.type ?? type;
  const returned: Inventory = { items: {} };
  moveItems(world.entities.get(processor, "inventory"), returned);
  const { previous } = process;
  // A site's were taken by its work, which is that under way.
  const building = result == null ? construction.get(type) : undefined;
  const materials = [
    ...(previous.type === "active" ? getRecipe(previous.recipe).inputs : []),
    ...(building != null ? getRecipe(building.recipe).inputs : []),
  ];
  for (const item of materials) addItemToInventory(returned, item);
  const founder = [...getDataConfig().placing.placeables].find(
    ([, placeable]) => placeable.domain === "entity" && placeable.type === built
  );
  if (founder != null) {
    addItemToInventory(returned, {
      type: founder[0],
      count: founder[1].cost,
    });
  }

  collect(worker, position, world, into => {
    moveItems(returned, into);
    // What there is no room for is left on the ground.
    dropInventory(returned, position, world, worker.id);
  });
  world.entities.despawn(processor);
};
