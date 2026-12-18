import {
  conveyorHead,
  conveyorLengthToTiles,
  FACINGS,
  facingToVec,
  turnedFacing,
  type ConveyorData,
  type Facing,
  type Pos,
  type StructureStore,
} from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { ConveyorBend } from "../../sprites/structure-sprites.ts";

interface PlacedConveyor {
  worldPos: Pos;
  data: ConveyorData;
}

// Whether a belt facing `facing` covers `tile` and ends at its far side.
export const endsOn = (
  structures: StructureStore,
  tile: Pos,
  facing: Facing
): boolean => {
  const belt = structures.structureAt(tile, "conveyor");
  if (belt?.data.facing !== facing) return false;

  const along = facingToVec[facing];
  const tail = pipe(
    along,
    vector.multiply(conveyorLengthToTiles(belt.data.length) - 0.5),
    vector.add(conveyorHead(belt.worldPos, belt.data))
  );
  const farSide = pipe(along, vector.multiply(0.5), vector.add(tile));
  return pipe(tail, vector.sub(farSide), vector.dot(along), Math.abs) < 0.5;
};

// How a belt facing `facing` bends, with a belt facing `feeder` running on to it.
export const bendOf = (facing: Facing, feeder: Facing): ConveyorBend => {
  // A belt coming in from the left turns what it carries anticlockwise.
  const left = facingToVec[turnedFacing(facing, -1)];
  return vector.dot(facingToVec[feeder], left) < 0
    ? "anticlockwise"
    : "clockwise";
};

/**
 * How the head of a belt bends, or `null` if it runs straight. It bends when a
 * belt at a right angle ends right behind it and nothing feeds it straight on.
 * The belt still faces the way it did; only its look changes.
 */
export const conveyorBend = (
  structures: StructureStore,
  belt: PlacedConveyor
): ConveyorBend | null => {
  const head = conveyorHead(belt.worldPos, belt.data);
  const ahead = facingToVec[belt.data.facing];
  // Whether a belt facing `facing` ends in the tile behind the head, feeding it.
  const feeds = (facing: Facing) =>
    endsOn(structures, vector.sub(head, facingToVec[facing]), facing);
  if (feeds(belt.data.facing)) return null;

  const feeder = FACINGS.find(
    facing => vector.dot(facingToVec[facing], ahead) === 0 && feeds(facing)
  );
  return feeder != null ? bendOf(belt.data.facing, feeder) : null;
};
