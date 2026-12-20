import {
  canWork,
  getDataConfig,
  isWorkable,
  placedName,
  placementAt,
  worldToTilePos,
  type EntityId,
  type PlacedKind,
  type Pos,
  type StructureRef,
  type StructureType,
  type Task,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { vector } from "vectyped/functional";

import type { PointerDetails } from "./clickable.ts";
import { snappedRunEnd } from "./conveyor-snap.ts";

// A kind of task whose target is picked in the world.
export type PickedTask =
  | { type: "gather" }
  | { type: "dropInventory" }
  // A structure is laid as a run, picked in two goes: where it starts is set
  // first, then where it ends.
  | { type: "place"; kind: PlacedKind; start?: Pos }
  | { type: "workProcess" };

// What the player is picking a target for, and whose task list it will join.
export type Picking = PickedTask & { entityId: EntityId };

// What can be gathered at the pointer, and the task which would gather it.
export const gatherableAt = (
  { target, worldPos }: PointerDetails,
  world: World
): { title: string; task: Task } | null => {
  const { drops, localisation } = getDataConfig();
  const ofStructure = ({
    type,
    domain,
    regionId,
    subTileId,
  }: StructureRef & { type: StructureType }) =>
    drops.structures[type] != null
      ? {
          title: localisation.structures[type],
          task: {
            type: "gather",
            target: { domain, regionId, subTileId },
          } as const,
        }
      : null;

  if (target == null) {
    if (worldPos == null) return null;
    // Belts are never the target, as what stands on them is drawn after them.
    const belt = world.structures.structureAt(worldPos, "conveyor");
    if (belt != null) return ofStructure(belt);

    const tile = world.terrain.optTileAt(worldPos);
    return tile != null && drops.tiles[tile] != null
      ? {
          title: localisation.tiles[tile],
          task: {
            type: "gather",
            target: { domain: "tile", pos: worldToTilePos(worldPos) },
          },
        }
      : null;
  }

  switch (target.domain) {
    case "entity":
      return drops.entities[target.type] != null
        ? {
            title: localisation.entities[target.type],
            task: {
              type: "gather",
              target: { domain: "entity", id: target.id },
            },
          }
        : null;

    case "structure":
      return ofStructure(target);

    default:
      return checkExhausted(target);
  }
};

// Where the pointer puts what is being placed: a run has its start picked
// first, and then its end, which snap to what they can join.
export const placingSpot = (
  { kind, start }: Extract<Picking, { type: "place" }>,
  worldPos: Pos,
  world: World
): { target: Pos; end: Pos | undefined } => {
  if (kind.domain !== "structure") return { target: worldPos, end: undefined };

  return start == null
    ? { target: snappedRunEnd(world, worldPos, "start"), end: undefined }
    : { target: start, end: snappedRunEnd(world, worldPos, "end") };
};

// The task made by picking what's at the pointer, or null if that won't do.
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
      return task?.type === "gather" &&
        task.target.domain === "entity" &&
        task.target.id === picking.entityId
        ? null
        : task;
    }

    case "dropInventory":
      // This task's target is a tile.
      return worldPos != null
        ? { type: "dropInventory", target: vector.floor(worldPos) }
        : null;

    case "place": {
      const { kind, start } = picking;
      if (worldPos == null) return null;

      const { target, end } = placingSpot(picking, worldPos, world);
      // A run which hasn't been started can only be started, not sent.
      const ready = kind.domain !== "structure" || start != null;
      return ready && placementAt(world, kind, target, end) != null
        ? { type: "place", kind, target, end }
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

// Says what is being picked.
export const describePicking = (picked: PickedTask): string => {
  switch (picked.type) {
    case "gather":
      return "Picking what to gather";

    case "dropInventory":
      return "Picking where to drop";

    case "place": {
      const { kind, start } = picked;
      const name = placedName(kind);
      return kind.domain === "structure"
        ? `Placing ${name}: click where it ${start == null ? "starts" : "ends"}`
        : `Placing ${name}`;
    }

    case "workProcess":
      return "Picking what to work";

    default:
      return checkExhausted(picked);
  }
};
