import { mapFilter, mapFind, pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { unsafeBounds } from "../geometry/bounds/index.ts";
import {
  facingOf,
  FACINGS,
  facingToVec,
  turnedFacing,
  type Facing,
} from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import { outsideOf, portsOfEntity, type Port } from "../process/ports.ts";
import type { PortKind } from "../process/types.ts";
import type { World } from "./index.ts";
import {
  conduitHead,
  conduitLegsBetween,
  conduitLengthToTiles,
  type RunFacings,
} from "./structure/helpers.ts";
import type { StructureStore } from "./structure/store.ts";
import type { ConduitType } from "./structure/types.ts";

// Whether a conduit of `type` facing `facing` covers `tile` and ends at its far
// side.
export const endsOn = (
  structures: StructureStore,
  tile: Pos,
  facing: Facing,
  type: ConduitType
): boolean => {
  const conduit = structures.structureAt(tile, type);
  if (conduit?.data.facing !== facing) return false;

  const along = facingToVec[facing];
  const tail = pipe(
    along,
    vector.multiply(conduitLengthToTiles(conduit.data.length) - 0.5),
    vector.add(conduitHead(conduit.worldPos, conduit.data))
  );
  const farSide = pipe(along, vector.multiply(0.5), vector.add(tile));
  return pipe(tail, vector.sub(farSide), vector.dot(along), Math.abs) < 0.5;
};

// Whether what is on `tile` puts out to a conduit of `type` going `facing`: one
// of its type which ends there, or for a pipe a pump.
export const feedsTile = (
  structures: StructureStore,
  tile: Pos,
  facing: Facing,
  type: ConduitType
): boolean =>
  endsOn(structures, tile, facing, type) ||
  (type === "pipe" &&
    structures.structureAt(tile, "pump")?.data.facing === facing);

// The ports of `kind` which conduits meet on the tile at `point`.
const portsMeeting = (world: World, point: Pos, kind: PortKind): Port[] => {
  const tile = vector.floor(point);
  // Wide enough to reach a building standing beside the tile.
  return world.lookup
    .overlapping(point, unsafeBounds([3, 3]))
    .flatMap(occupant =>
      occupant.domain === "entity" ? portsOfEntity(world, occupant.id) : []
    )
    .filter(
      port =>
        port.kind === kind &&
        pipe(outsideOf(port), vector.floor, vector.equals(tile))
    );
};

// Which ways a run of `type` comes on to the tile at `point`.
const feedsInto = (world: World, point: Pos, type: ConduitType): Facing[] => [
  ...FACINGS.filter(facing =>
    feedsTile(
      world.structures,
      vector.sub(point, facingToVec[facing]),
      facing,
      type
    )
  ),
  ...portsMeeting(world, point, "output").map(({ side }) => side),
];

// Which ways a run can end on the tile at `point` to join what is beside it.
export const joinsFrom = (
  world: World,
  point: Pos,
  type: ConduitType
): Facing[] => [
  ...portsMeeting(world, point, "input").map(({ side }) =>
    turnedFacing(side, 2)
  ),
  // A conduit ahead which runs the same way starts there.
  ...FACINGS.filter(
    facing =>
      world.structures.structureAt(vector.add(point, facingToVec[facing]), type)
        ?.data.facing === facing
  ),
];

/**
 * Every way a run of `type` from `start` to `end` could face, the most natural
 * first: carrying on from and into what it joins, or else across before up or
 * down. A run of a single tile faces one way.
 */
export const runRoutes = (
  world: World,
  type: ConduitType,
  start: Pos,
  end: Pos
): RunFacings[] => {
  const delta = vector.sub(vector.floor(end), vector.floor(start));
  const [dx, dy] = delta;
  const towards = mapFilter(
    [
      [dx, 0],
      [0, dy],
    ] satisfies Pos[],
    facingOf
  );

  const feeds = feedsInto(world, start, type);
  const joins = joinsFrom(world, end, type);
  // Nothing may run back into what feeds it.
  const usable = (facing: Facing) => !feeds.includes(turnedFacing(facing, 2));

  if (vector.equals(delta, [0, 0])) {
    return [...new Set([...feeds, ...joins, ...FACINGS])]
      .filter(usable)
      .map(facing => ({ from: facing, to: facing }));
  }

  return [...new Set([...feeds, ...towards, ...FACINGS])]
    .filter(usable)
    .flatMap(from => {
      // In line carries straight on; out of line turns towards the end.
      const forward = facingToVec[from];
      const aside = facingOf(
        vector.sub(delta, vector.multiply(forward, vector.dot(delta, forward)))
      );
      const onward = aside != null ? [aside, from] : [from];
      const ends =
        joins.length > 0 ? joins : [...new Set([...onward, ...FACINGS])];
      return ends.map(to => ({ from, to }));
    })
    .filter(facings => conduitLegsBetween(start, end, facings) != null);
};

// The routes which start facing `from`, or all of them if none does.
export const routesFrom = (
  routes: readonly RunFacings[],
  from: Facing | undefined
): readonly RunFacings[] => {
  const started = routes.filter(route => route.from === from);
  return started.length > 0 ? started : routes;
};

/**
 * The route which best keeps what was chosen: the start if any route has it,
 * then the end.
 */
export const chooseRoute = (
  routes: readonly RunFacings[],
  { from, to }: Partial<RunFacings>
): RunFacings | undefined => {
  const pool = routesFrom(routes, from);
  return pool.find(route => route.to === to) ?? pool[0];
};

/**
 * The facing clockwise on from `current` out of those allowed, or `current` if
 * there is no other.
 */
export const nextFacing = (
  allowed: readonly Facing[],
  current: Facing
): Facing =>
  mapFind(FACINGS, (_, turns) => {
    const facing = turnedFacing(current, turns + 1);
    return allowed.includes(facing) ? facing : null;
  }) ?? current;
