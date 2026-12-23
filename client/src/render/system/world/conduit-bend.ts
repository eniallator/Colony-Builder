import {
  conduitHead,
  FACINGS,
  facingToVec,
  feedsTile,
  turnedFacing,
  type ConduitData,
  type ConduitType,
  type Facing,
  type Pos,
  type StructureStore,
} from "@colony-builder/shared";
import { vector } from "vectyped/functional";

import type { ConduitBend } from "../../sprites/structure-sprites.ts";

interface PlacedConduit {
  type: ConduitType;
  worldPos: Pos;
  data: ConduitData;
}

// How a conduit facing `facing` bends, with one facing `feeder` running on to it.
export const bendOf = (facing: Facing, feeder: Facing): ConduitBend => {
  // Coming in from the left turns a run anticlockwise.
  const left = facingToVec[turnedFacing(facing, -1)];
  return vector.dot(facingToVec[feeder], left) < 0
    ? "anticlockwise"
    : "clockwise";
};

/**
 * How the head of a conduit bends, or `null` if it runs straight. It bends when
 * it is fed from right behind it at a right angle and nothing feeds it
 * straight on. It still faces the way it did; only its look changes.
 */
export const conduitBend = (
  structures: StructureStore,
  { type, worldPos, data }: PlacedConduit
): ConduitBend | null => {
  const head = conduitHead(worldPos, data);
  const ahead = facingToVec[data.facing];
  // Whether the tile behind the head feeds it, going `facing`.
  const feeds = (facing: Facing) =>
    feedsTile(structures, vector.sub(head, facingToVec[facing]), facing, type);
  if (feeds(data.facing)) return null;

  const feeder = FACINGS.find(
    facing => vector.dot(facingToVec[facing], ahead) === 0 && feeds(facing)
  );
  return feeder != null ? bendOf(data.facing, feeder) : null;
};
