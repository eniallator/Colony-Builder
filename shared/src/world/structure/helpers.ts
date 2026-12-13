import type { Vector } from "vectyped/classes";

import { getDataConfig } from "../../config/index.ts";
import type { Bounds } from "../../geometry/bounds/index.ts";
import { facingToVec, type Facing } from "../../geometry/facing.ts";
import type { ConveyorData, StructureOf, StructureType } from "./types.ts";

export const conveyorLengthToTiles = (length: number): number =>
  length / getDataConfig().world.subRegionSideLength;

/** The centre of a belt's first tile. */
export const conveyorHead = (
  position: Vector<2>,
  { facing, length }: ConveyorData
): Vector<2> =>
  position
    .copy()
    .sub(
      facingToVec[facing]
        .copy()
        .multiply((conveyorLengthToTiles(length) - 1) / 2)
    );

/** The part of a belt between two distances, in tiles, along it from `head`. */
export const conveyorSpan = (
  head: Vector<2>,
  facing: Facing,
  from: number,
  to: number
): { position: Vector<2>; bounds: Bounds } => ({
  position: head
    .copy()
    .add(facingToVec[facing].copy().multiply((from + to - 1) / 2)),
  bounds: structureBoundsOf("conveyor", {
    facing,
    length: (to - from) * getDataConfig().world.subRegionSideLength,
  }),
});

const boundsByType: {
  [T in StructureType]: (data: StructureOf<T>["data"]) => Bounds;
} = {
  cactus: () => getDataConfig().structures.bounds.cactus,
  tree: () => getDataConfig().structures.bounds.tree,
  mushroom: () => getDataConfig().structures.bounds.mushroom,
  fern: () => getDataConfig().structures.bounds.fern,
  conveyor: ({ facing, length }) => {
    const tiles = conveyorLengthToTiles(length);
    return facingToVec[facing].x() !== 0
      ? { width: tiles, height: 1 }
      : { width: 1, height: tiles };
  },
};

export const structureBoundsOf = <T extends StructureType>(
  type: T,
  data: StructureOf<T>["data"]
): Bounds => boundsByType[type](data);

export const splitConveyor = (
  [x, y]: [x: number, y: number],
  facing: Facing,
  tiles: number
): { worldPos: [x: number, y: number]; data: ConveyorData }[] => {
  const { regionSideLength, subRegionSideLength } = getDataConfig().world;
  const horizontal = facingToVec[facing].x() !== 0;

  // Pieces as `[start, length]` along the belt's axis, in tiles.
  const cut = (
    start: number,
    remaining: number
  ): [start: number, length: number][] => {
    if (remaining <= 0) return [];
    const boundary =
      (Math.floor(start / regionSideLength) + 1) * regionSideLength;
    const length = Math.min(remaining, boundary - start);
    return [[start, length], ...cut(start + length, remaining - length)];
  };

  return cut((horizontal ? x : y) - tiles / 2, tiles).map(([start, length]) => {
    const middle = start + length / 2;
    return {
      worldPos: horizontal ? [middle, y] : [x, middle],
      data: { facing, length: Math.round(length * subRegionSideLength) },
    };
  });
};
