import {
  canWork,
  chooseRoute,
  conduitTypes,
  encBuildingType,
  getWorldConfig,
  isWorkable,
  joinsFrom,
  nextFacing,
  placementAt,
  portNear,
  routesFrom,
  runRoutes,
  turnedFacing,
  worldToTilePos,
  type EntityId,
  type Gather,
  type PlacedKind,
  type Pos,
  type RunFacings,
  type StructureRef,
  type StructureType,
  type Task,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { mapFind } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getClientConfig, placedName } from "../config/index.ts";
import type { PointerDetails } from "./clickable.ts";
import { snappedRunEnd } from "./conduit-snap.ts";

// A kind of task whose target is picked in the world.
export type PickedTask =
  | { type: "gather" }
  | { type: "dropInventory" }
  // A structure is laid as a run, picked in two goes: where it starts is set
  // first, then where it ends.
  | {
      type: "place";
      kind: PlacedKind;
      start?: Pos;
      // The ways the ends of a run were turned to face.
      chosen?: Partial<RunFacings>;
    }
  | { type: "workProcess" };

// What the player is picking a target for, and whose task list it will join.
export type Picking = PickedTask & { entityId: EntityId };

// What can be gathered at the pointer, and the task which would gather it.
export const gatherableAt = (
  { target, worldPos }: PointerDetails,
  world: World
): { title: string; task: Gather } | null => {
  const { drops } = getWorldConfig();
  const { localisation } = getClientConfig();
  // A port is picked over the building it is on.
  if (
    worldPos != null &&
    (target == null ||
      (target.domain === "entity" && encBuildingType.guard(target.type)))
  ) {
    const port = portNear(world, worldPos);
    if (port != null && drops.ports[port.kind] != null) {
      const { id, kind, spot } = port;
      return {
        title: placedName({ domain: "port", type: kind }),
        task: { type: "gather", target: { domain: "port", id, spot } },
      };
    }
  }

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
    // Conduits are never the target, as what stands on them is drawn after
    // them.
    const conduit = mapFind(conduitTypes, type =>
      world.structures.structureAt(worldPos, type)
    );
    if (conduit != null) return ofStructure(conduit);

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

// Where something is being placed, and where a run of it ends.
export interface PlacingSpot {
  target: Pos;
  end: Pos | undefined;
}

// Where the pointer puts what is being placed: a run has its start picked
// first, and then its end, which snap to what they can join.
export const placingSpot = (
  { kind, start }: Extract<Picking, { type: "place" }>,
  worldPos: Pos,
  world: World
): PlacingSpot => {
  if (kind.domain !== "structure") return { target: worldPos, end: undefined };

  return start == null
    ? {
        target: snappedRunEnd(world, kind.type, worldPos, "start"),
        end: undefined,
      }
    : { target: start, end: snappedRunEnd(world, kind.type, worldPos, "end") };
};

// Which way what is being placed faces, keeping what was chosen where it can.
export const runFacingsAt = (
  { kind, chosen = {} }: Extract<Picking, { type: "place" }>,
  { target, end = target }: PlacingSpot,
  world: World
): RunFacings | undefined => {
  if (kind.domain === "pump") {
    // Unless turned, it faces what a pipe there would join.
    const facing = chosen.from ?? joinsFrom(world, target, "pipe")[0] ?? "up";
    return { from: facing, to: facing };
  }
  return kind.domain === "structure"
    ? chooseRoute(runRoutes(world, kind.type, target, end), chosen)
    : undefined;
};

/**
 * What is chosen once the end being picked is turned on to the next facing it
 * may have.
 */
export const turnedChoice = (
  picking: Extract<Picking, { type: "place" }>,
  spot: PlacingSpot,
  world: World
): Partial<RunFacings> => {
  const { kind, chosen = {} } = picking;
  const { target, end } = spot;
  const facings = runFacingsAt(picking, spot, world);
  if (facings == null) return chosen;
  // What faces a way without being a run turns all of the way round.
  if (kind.domain !== "structure") {
    return { ...chosen, from: turnedFacing(facings.from, 1) };
  }

  const routes = runRoutes(world, kind.type, target, end ?? target);
  const side = end == null ? "from" : "to";
  const pool = end == null ? routes : routesFrom(routes, chosen.from);
  return {
    ...chosen,
    [side]: nextFacing(
      pool.map(option => option[side]),
      facings[side]
    ),
  };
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

      const spot = placingSpot(picking, worldPos, world);
      const { target, end } = spot;
      // A run which hasn't been started can only be started, not sent.
      const ready = kind.domain !== "structure" || start != null;
      const facings = runFacingsAt(picking, spot, world);
      return ready && placementAt(world, kind, target, end, facings) != null
        ? { type: "place", kind, target, end, facings }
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
      if (kind.domain === "structure") {
        return `Placing ${name}: click where it ${start == null ? "starts" : "ends"}, R to turn`;
      }
      return kind.domain === "pump"
        ? `Placing ${name}: R to turn`
        : `Placing ${name}`;
    }

    case "workProcess":
      return "Picking what to work";

    default:
      return checkExhausted(picked);
  }
};
