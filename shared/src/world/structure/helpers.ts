import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getDataConfig } from "../../config/index.ts";
import type { Bounds } from "../../geometry/bounds/index.ts";
import { facingToVec, type Facing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import type { ConveyorData, StructureOf, StructureType } from "./types.ts";

export const conveyorLengthToTiles = (length: number): number =>
  length / getDataConfig().world.subTileSideLength;

/** The centre of a belt's first tile. */
export const conveyorHead = (
  position: Pos,
  { facing, length }: ConveyorData
): Pos =>
  pipe(
    facingToVec[facing],
    vector.multiply((1 - conveyorLengthToTiles(length)) / 2),
    vector.add(position)
  );

/** The part of a belt between two distances, in tiles, along it from `head`. */
export const conveyorSpan = (
  head: Pos,
  facing: Facing,
  from: number,
  to: number
): { position: Pos; bounds: Bounds } => ({
  position: pipe(
    facingToVec[facing],
    vector.multiply((from + to - 1) / 2),
    vector.add(head)
  ),
  bounds: structureBoundsOf("conveyor", {
    facing,
    length: (to - from) * getDataConfig().world.subTileSideLength,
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
    const [directionX] = facingToVec[facing];
    return directionX !== 0
      ? { width: tiles, height: 1 }
      : { width: 1, height: tiles };
  },
};

export const structureBoundsOf = <T extends StructureType>(
  type: T,
  data: StructureOf<T>["data"]
): Bounds => boundsByType[type](data);

export const splitConveyor = (
  pos: Pos,
  facing: Facing,
  tiles: number
): { worldPos: Pos; data: ConveyorData }[] => {
  const { regionSideLength, subTileSideLength } = getDataConfig().world;
  // The axis the belt runs along.
  const axis = facingToVec[facing][0] !== 0 ? 0 : 1;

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

  return cut(pos[axis] - tiles / 2, tiles).map(([start, length]) => ({
    worldPos: vector.with(pos, axis, start + length / 2),
    data: { facing, length: Math.round(length * subTileSideLength) },
  }));
};
