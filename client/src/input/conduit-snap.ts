import {
  FACINGS,
  facingToVec,
  feedsTile,
  outsideOf,
  portsOfEntity,
  unsafeBounds,
  type ConduitType,
  type PortKind,
  type Pos,
  type World,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";

import { getClientConfig } from "../config/index.ts";
import { snapped, tilesNear, type SnapSource } from "./snap.ts";

// Which end of a run a spot is for.
export type RunEnd = "start" | "end";

// The tiles where conduits meet the `kind` of port of the buildings around.
const portTiles =
  (kind: PortKind): SnapSource =>
  (world, point, distance) => {
    // Wide enough to reach a building whose port is within the distance.
    const reach = 2 * (distance + 2);
    return world.lookup
      .overlapping(point, unsafeBounds([reach, reach]))
      .flatMap(occupant =>
        occupant.domain === "entity"
          ? portsOfEntity(world, occupant.id)
              .filter(port => port.kind === kind)
              .map(outsideOf)
          : []
      );
  };

// The free tiles around which carry on from what feeds a conduit.
const conduitEnds =
  (type: ConduitType): SnapSource =>
  (world, point, distance) =>
    tilesNear(point, distance).filter(
      spot =>
        world.structures.structureAt(spot, type) == null &&
        FACINGS.some(facing =>
          feedsTile(
            world.structures,
            vector.sub(spot, facingToVec[facing]),
            facing,
            type
          )
        )
    );

// The free tiles around which run on to the start of a conduit.
const conduitStarts =
  (type: ConduitType): SnapSource =>
  (world, point, distance) =>
    tilesNear(point, distance).filter(
      spot =>
        world.structures.structureAt(spot, type) == null &&
        // A free tile ahead of which one runs the same way is its start.
        FACINGS.some(
          facing =>
            world.structures.structureAt(
              vector.add(spot, facingToVec[facing]),
              type
            )?.data.facing === facing
        )
    );

// A run starts where another ends or where a building puts items out, and ends
// where another starts or where a building takes them in. Starting where one
// starts, or ending where one ends, joins nothing.
const sourcesOf = (type: ConduitType, end: RunEnd): readonly SnapSource[] =>
  end === "start"
    ? [portTiles("output"), conduitEnds(type)]
    : [portTiles("input"), conduitStarts(type)];

// Where `point` snaps to as the start or the end of a run of `type`.
export const snappedRunEnd = (
  world: World,
  type: ConduitType,
  point: Pos,
  end: RunEnd
): Pos =>
  snapped(
    world,
    point,
    sourcesOf(type, end),
    getClientConfig().conveyor.snapDistance
  );
