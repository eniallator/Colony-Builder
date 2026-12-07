import {
  getDataConfig,
  isWorkable,
  placeableAt,
  type EntityId,
  type Facing,
  type ItemType,
  type Task,
  type Tile,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";

import type { PointerDetails } from "./clickable.ts";
import { itemLabels } from "./item.ts";

/** A kind of task whose target is picked in the world. */
export type PickedTask =
  | { type: "gather" }
  | { type: "dropInventory" }
  | { type: "placeItem"; itemType: ItemType; facing?: Facing }
  | { type: "workProcess" };

/** What the player is picking a target for, and whose task list it will join. */
export type Picking = PickedTask & { entityId: EntityId };

const depositTitles: Partial<Record<Tile, string>> = {
  iron_deposit: "Iron Deposit",
  copper_deposit: "Copper Deposit",
  stone: "Stone",
};

/** What can be gathered at the pointer, and the task which would gather it. */
export const gatherableAt = (
  { target, worldPos }: PointerDetails,
  world: World
): { title: string; task: Task } | null => {
  if (target == null) {
    if (worldPos == null) return null;
    const tile = world.terrain.optTileAt(...worldPos.toArray());
    const title = tile != null ? depositTitles[tile] : undefined;
    return title != null
      ? {
          title,
          task: { type: "gatherTile", target: worldPos },
        }
      : null;
  }

  switch (target.domain) {
    case "entity":
      return target.type === "robot" || target.type === "pile"
        ? {
            title: target.type,
            task: { type: "gatherEntity", id: target.id },
          }
        : null;

    case "structure": {
      const { type, regionId, subRegionId } = target;
      return {
        title: type,
        task: {
          type: "gatherStructure",
          regionId,
          subRegionId,
        },
      };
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
        ? { type: "dropInventory", target: worldPos.copy().floor() }
        : null;

    case "placeItem": {
      const { itemType, facing } = picking;
      return worldPos != null && placeableAt(world, itemType, worldPos) != null
        ? { type: "placeItem", itemType, target: worldPos, facing }
        : null;
    }

    case "workProcess": {
      const { target } = details;
      return target?.domain === "entity" && isWorkable(world, target.id)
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
      const { placing, processing } = getDataConfig();
      const placeable = placing.placeables.get(itemType);
      // A building can be turned before it is put down.
      if (
        placeable?.domain === "entity" &&
        processing.construction.has(placeable.type)
      ) {
        return `Placing ${placeable.type}: R turns it`;
      }
      // Rock goes down as a pile, so that's what's being placed.
      return placeable?.type === "pile"
        ? "Placing Pile"
        : `Placing ${itemLabels[itemType]}`;
    }

    case "workProcess":
      return "Picking what to work";

    default:
      return checkExhausted(picked);
  }
};
