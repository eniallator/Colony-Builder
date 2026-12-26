import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getWorldConfig } from "../../config/index.ts";
import {
  TILE_BOUNDS,
  unsafeBounds,
  type Bounds,
} from "../../geometry/bounds/index.ts";
import { facingOf, facingToVec, type Facing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import type { ConduitData, StructureOf, StructureType } from "./types.ts";

export const conduitLengthToTiles = (length: number): number =>
  length / getWorldConfig().world.subTileSideLength;

// The centre of a conduit's first tile.
export const conduitHead = (
  position: Pos,
  { facing, length }: ConduitData
): Pos =>
  pipe(
    facingToVec[facing],
    vector.multiply((1 - conduitLengthToTiles(length)) / 2),
    vector.add(position)
  );

const conduitBoundsOf = ({ facing, length }: ConduitData): Bounds => {
  const tiles = conduitLengthToTiles(length);
  const [directionX] = facingToVec[facing];
  return unsafeBounds(directionX !== 0 ? [tiles, 1] : [1, tiles]);
};

// The part of a conduit between two distances, in tiles, along it from `head`.
export const conduitSpan = (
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
  bounds: conduitBoundsOf({
    facing,
    length: (to - from) * getWorldConfig().world.subTileSideLength,
  }),
});

const boundsByType: {
  [T in StructureType]: (data: StructureOf<T>["data"]) => Bounds;
} = {
  cactus: () => getWorldConfig().structures.bounds.cactus,
  tree: () => getWorldConfig().structures.bounds.tree,
  mushroom: () => getWorldConfig().structures.bounds.mushroom,
  fern: () => getWorldConfig().structures.bounds.fern,
  spruce: () => getWorldConfig().structures.bounds.spruce,
  ice_crystal: () => getWorldConfig().structures.bounds.ice_crystal,
  obsidian: () => getWorldConfig().structures.bounds.obsidian,
  sulfur_crystal: () => getWorldConfig().structures.bounds.sulfur_crystal,
  bones: () => getWorldConfig().structures.bounds.bones,
  dry_scrub: () => getWorldConfig().structures.bounds.dry_scrub,
  conveyor: conduitBoundsOf,
  pipe: conduitBoundsOf,
  pump: () => TILE_BOUNDS,
};

export const structureBoundsOf = <T extends StructureType>(
  type: T,
  data: StructureOf<T>["data"]
): Bounds => boundsByType[type](data);

export const splitConduit = (
  pos: Pos,
  facing: Facing,
  tiles: number
): { worldPos: Pos; data: ConduitData }[] => {
  const { regionSideLength, subTileSideLength } = getWorldConfig().world;
  // The axis the conduit runs along.
  const axis = facingToVec[facing][0] !== 0 ? 0 : 1;

  // Pieces as `[start, length]` along the conduit's axis, in tiles.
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

// One straight stretch of a run.
export interface ConduitLeg {
  facing: Facing;
  // The centre of its first tile.
  head: Pos;
  // What it is made of, as the region edges cut it.
  pieces: { worldPos: Pos; data: ConduitData }[];
}

const legOf = (head: Pos, facing: Facing, tiles: number): ConduitLeg => ({
  facing,
  head,
  pieces: splitConduit(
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
 * The straight stretches which run from the tile at `start`, facing `from`, to
 * the tile at `end`, facing `to`, or nothing if there is no such run. Facings at
 * a right angle turn one corner; matching ones which are out of line cross over
 * halfway. A single tile faces `from`.
 */
export const conduitLegsBetween = (
  start: Pos,
  end: Pos,
  { from, to }: RunFacings
): ConduitLeg[] | null => {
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
