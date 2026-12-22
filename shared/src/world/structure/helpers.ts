import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getDataConfig } from "../../config/index.ts";
import { unsafeBounds, type Bounds } from "../../geometry/bounds/index.ts";
import { facingOf, facingToVec, type Facing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import type { ConveyorData, StructureOf, StructureType } from "./types.ts";

export const conveyorLengthToTiles = (length: number): number =>
  length / getDataConfig().world.subTileSideLength;

// The centre of a belt's first tile.
export const conveyorHead = (
  position: Pos,
  { facing, length }: ConveyorData
): Pos =>
  pipe(
    facingToVec[facing],
    vector.multiply((1 - conveyorLengthToTiles(length)) / 2),
    vector.add(position)
  );

// The part of a belt between two distances, in tiles, along it from `head`.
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
  spruce: () => getDataConfig().structures.bounds.spruce,
  ice_crystal: () => getDataConfig().structures.bounds.ice_crystal,
  obsidian: () => getDataConfig().structures.bounds.obsidian,
  sulfur_crystal: () => getDataConfig().structures.bounds.sulfur_crystal,
  bones: () => getDataConfig().structures.bounds.bones,
  dry_scrub: () => getDataConfig().structures.bounds.dry_scrub,
  conveyor: ({ facing, length }) => {
    const tiles = conveyorLengthToTiles(length);
    const [directionX] = facingToVec[facing];
    return unsafeBounds(directionX !== 0 ? [tiles, 1] : [1, tiles]);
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

// The belts of one straight stretch of a run.
export interface ConveyorLeg {
  facing: Facing;
  // The centre of its first tile.
  head: Pos;
  // What it is made of, as the region edges cut it.
  belts: { worldPos: Pos; data: ConveyorData }[];
}

const legOf = (head: Pos, facing: Facing, tiles: number): ConveyorLeg => ({
  facing,
  head,
  belts: splitConveyor(
    pipe(
      facingToVec[facing],
      vector.multiply((tiles - 1) / 2),
      vector.add(head)
    ),
    facing,
    tiles
  ),
});

// Which way the first and last tiles of a run face.
export interface RunFacings {
  from: Facing;
  to: Facing;
}

/**
 * The stretches of belt which run from the tile at `start`, facing `from`, to
 * the tile at `end`, facing `to`, or nothing if there is no such run. Facings at
 * a right angle turn one corner; matching ones which are out of line cross over
 * halfway. A single tile faces `from`.
 */
export const conveyorLegsBetween = (
  start: Pos,
  end: Pos,
  { from, to }: RunFacings
): ConveyorLeg[] | null => {
  const centreOf = (point: Pos): Pos =>
    pipe(point, vector.floor, vector.add(0.5));
  const head = centreOf(start);
  const delta = vector.sub(centreOf(end), head);
  if (vector.equals(delta, [0, 0])) return [legOf(head, from, 1)];

  const forward = facingToVec[from];
  const along = vector.dot(delta, forward);
  const after = (tiles: number): Pos =>
    pipe(forward, vector.multiply(tiles), vector.add(head));

  // Each stretch stops short of the tile the next one starts on.
  if (from !== to) {
    const onward = vector.dot(delta, facingToVec[to]);
    // Opposite facings have no corner between them.
    return vector.dot(forward, facingToVec[to]) === 0 &&
      along >= 1 &&
      onward >= 0
      ? [legOf(head, from, along), legOf(after(along), to, onward + 1)]
      : null;
  }

  const aside = vector.sub(delta, vector.multiply(forward, along));
  const across = facingOf(aside);
  if (across == null) {
    return along >= 0 ? [legOf(head, from, along + 1)] : null;
  }
  if (along < 1) return null;

  const half = Math.ceil(along / 2);
  const width = vector.getMagnitude(aside);
  return [
    legOf(head, from, half),
    legOf(after(half), across, width),
    legOf(vector.add(after(half), aside), to, along - half + 1),
  ];
};
