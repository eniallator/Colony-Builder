import {
  FACINGS,
  facingToVec,
  getDataConfig,
  outsideOf,
  portsOfEntity,
  unsafeBounds,
  type PortKind,
  type Pos,
  type World,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";

import { endsOn } from "../render/system/world/conveyor-bend.ts";
import { snapped, tilesNear, type SnapSource } from "./snap.ts";

// Which end of a run of belt a spot is for.
export type RunEnd = "start" | "end";

// The tiles where belts meet the `kind` of port of the buildings around.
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

// The free tiles around which carry on from the end of a belt.
const beltEnds: SnapSource = (world, point, distance) =>
  tilesNear(point, distance).filter(
    spot =>
      world.structures.structureAt(spot, "conveyor") == null &&
      FACINGS.some(facing =>
        endsOn(world.structures, vector.sub(spot, facingToVec[facing]), facing)
      )
  );

// The free tiles around which run on to the start of a belt.
const beltStarts: SnapSource = (world, point, distance) =>
  tilesNear(point, distance).filter(
    spot =>
      world.structures.structureAt(spot, "conveyor") == null &&
      // A free tile ahead of which a belt runs the same way is its start.
      FACINGS.some(
        facing =>
          world.structures.structureAt(
            vector.add(spot, facingToVec[facing]),
            "conveyor"
          )?.data.facing === facing
      )
  );

// A belt starts where another ends or where a building puts items out, and
// ends where another starts or where a building takes them in. Starting where
// one starts, or ending where one ends, joins nothing.
const sources: Record<RunEnd, readonly SnapSource[]> = {
  start: [portTiles("output"), beltEnds],
  end: [portTiles("input"), beltStarts],
};

// Where `point` snaps to as the start or the end of a run of belt.
export const snappedRunEnd = (world: World, point: Pos, end: RunEnd): Pos =>
  snapped(world, point, sources[end], getDataConfig().conveyor.snapDistance);
