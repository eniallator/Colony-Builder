import {
  conveyorHead,
  conveyorLengthToTiles,
  FACINGS,
  facingToVec,
  type ConveyorData,
  type Facing,
  type StructureStore,
} from "@colony-builder/shared";
import { Vector } from "vectyped/classes";

import type { ConveyorBend } from "../../sprites/structure-sprites.ts";

interface PlacedConveyor {
  worldPos: [x: number, y: number];
  data: ConveyorData;
}

// Whether a belt facing `facing` covers `tile` and ends at its far side.
const endsOn = (
  structures: StructureStore,
  tile: Vector<2>,
  facing: Facing
): boolean => {
  const belt = structures.structureAt(...tile.toArray(), "conveyor");
  if (belt?.data.facing !== facing) return false;

  const along = facingToVec[facing];
  const tail = conveyorHead(Vector.create(...belt.worldPos), belt.data).add(
    along.copy().multiply(conveyorLengthToTiles(belt.data.length) - 0.5)
  );
  const farSide = tile.copy().add(along.copy().multiply(0.5));
  return Math.abs(tail.sub(farSide).dot(along)) < 0.5;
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
  const head = conveyorHead(Vector.create(...belt.worldPos), belt.data);
  const ahead = facingToVec[belt.data.facing];
  // Whether a belt facing `facing` ends in the tile behind the head, feeding it.
  const feeds = (facing: Facing) =>
    endsOn(structures, head.copy().sub(facingToVec[facing]), facing);
  if (feeds(belt.data.facing)) return null;

  const feeder = FACINGS.find(
    facing => facingToVec[facing].dot(ahead) === 0 && feeds(facing)
  );
  if (feeder == null) return null;

  // A belt coming in from the left turns what it carries anticlockwise.
  const left = Vector.create(ahead.y(), -ahead.x());
  return facingToVec[feeder].dot(left) < 0 ? "anticlockwise" : "clockwise";
};
