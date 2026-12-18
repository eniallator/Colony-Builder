import {
  buildableAt,
  canWork,
  getDataConfig,
  isWorkable,
  placeableAt,
  placedName,
  type BuildingType,
  type EntityId,
  type Facing,
  type ItemType,
  type Task,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { vector } from "vectyped/functional";

import type { PointerDetails } from "./clickable.ts";

/** A kind of task whose target is picked in the world. */
export type PickedTask =
  | { type: "gather" }
  | { type: "dropInventory" }
  | { type: "placeItem"; itemType: ItemType; facing?: Facing }
  | { type: "placeBuilding"; building: BuildingType; facing?: Facing }
  | { type: "workProcess" };

/** What the player is picking a target for, and whose task list it will join. */
export type Picking = PickedTask & { entityId: EntityId };

/** What can be gathered at the pointer, and the task which would gather it. */
export const gatherableAt = (
  { target, worldPos }: PointerDetails,
  world: World
): { title: string; task: Task } | null => {
  const { drops, localisation } = getDataConfig();
  if (target == null) {
    if (worldPos == null) return null;
    const tile = world.terrain.optTileAt(worldPos);
    return tile != null && drops.tiles.has(tile)
      ? {
          title: localisation.tiles[tile],
          task: { type: "gatherTile", target: worldPos },
        }
      : null;
  }

  switch (target.domain) {
    case "entity":
      return drops.entities.has(target.type)
        ? {
            title: localisation.entities[target.type],
            task: { type: "gatherEntity", id: target.id },
          }
        : null;

    case "structure": {
      const { type, regionId, subTileId } = target;
      return drops.structures.has(type)
        ? {
            title: localisation.structures[type],
            task: { type: "gatherStructure", regionId, subTileId },
          }
        : null;
    }

    default:
      return checkExhausted(target);
  }
};

/** The task made by picking what's at the pointer, or null if that won't do. */
export const pickedTask = (
  picking: Picking,
  details: PointerDetails,
  world: World
): Task | null => {
  const { worldPos } = details;
  switch (picking.type) {
    case "gather": {
      const task = gatherableAt(details, world)?.task ?? null;
      // Nothing can gather itself.
      return task?.type === "gatherEntity" && task.id === picking.entityId
        ? null
        : task;
    }

    case "dropInventory":
      // This task's target is a tile.
      return worldPos != null
        ? { type: "dropInventory", target: vector.floor(worldPos) }
        : null;

    case "placeItem": {
      const { itemType, facing } = picking;
      return worldPos != null && placeableAt(world, itemType, worldPos) != null
        ? { type: "placeItem", itemType, target: worldPos, facing }
        : null;
    }

    case "placeBuilding": {
      const { building, facing } = picking;
      return worldPos != null && buildableAt(world, building, worldPos)
        ? { type: "placeBuilding", building, target: worldPos, facing }
        : null;
    }

    case "workProcess": {
      const { target } = details;
      return target?.domain === "entity" &&
        isWorkable(world, target.id) &&
        canWork(world, picking.entityId, target.id)
        ? { type: "workProcess", processor: target.id }
        : null;
    }

    default:
      return checkExhausted(picking);
  }
};

/** Says what is being picked. */
export const describePicking = (picked: PickedTask): string => {
  switch (picked.type) {
    case "gather":
      return "Picking what to gather";

    case "dropInventory":
      return "Picking where to drop";

    case "placeItem": {
      const { itemType } = picked;
      const { placing, localisation } = getDataConfig();
      const placeable = placing.placeables.get(itemType);
      // What goes down is named for what it becomes, not for the item.
      return `Placing ${
        placeable != null ? placedName(placeable) : localisation.items[itemType]
      }`;
    }

    // A building can be turned before it is put down.
    case "placeBuilding":
      return `Placing ${getDataConfig().localisation.entities[picked.building]}: R turns it`;

    case "workProcess":
      return "Picking what to work";

    default:
      return checkExhausted(picked);
  }
};
