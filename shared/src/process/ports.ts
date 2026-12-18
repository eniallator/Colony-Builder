import { typedKeys } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { unsafeBounds, type Bounds } from "../geometry/bounds/types.ts";
import { facingToVec, turnsOf, type Facing } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import type { EntityId } from "../world/entity/types.ts";
import type { World } from "../world/index.ts";

// Where a building's belts meet it, as the centres of the tiles they use.
export interface Ports {
  // The tile items are taken in from.
  input: Pos;
  // The tile just outside the building, which items are put down on.
  output: Pos;
}

/**
 * The ports of a building of `bounds` at `position`. Facing right, they are in
 * the top row, in on the left and out on the right, and they turn with it.
 */
export const portsOf = (
  position: Pos,
  bounds: Bounds,
  facing: Facing
): Ports => {
  // The top left tile's centre, relative to the building's centre.
  const inset = vector.sub([0.5, 0.5], vector.divide(bounds, 2));
  // A clockwise quarter turn about the centre takes (x, y) to (-y, x).
  const turn = (offset: Pos): Pos => {
    let turned = offset;
    for (let i = 0; i < turnsOf(facing); i++) {
      const [x, y] = turned;
      turned = [-y, x];
    }
    return vector.add(turned, position);
  };

  return {
    input: turn(inset),
    output: vector.add(
      turn(vector.add(inset, [bounds[0] - 1, 0])),
      facingToVec[facing]
    ),
  };
};

// Which way the processor `id`, a building or a site, faces, if it is one.
export const processorFacing = (
  world: World,
  id: EntityId
): Facing | undefined =>
  world.entities.optGet(id, "process") != null
    ? (world.entities.optGet(id, "facing") ??
      world.entities.optGet(id, "result")?.facing)
    : undefined;

// The ports of the processor `id`, a building or a site, if it is one.
export const portsOfEntity = (
  world: World,
  id: EntityId
): Ports | undefined => {
  const facing = processorFacing(world, id);
  return facing != null
    ? portsOf(
        world.entities.get(id, "position"),
        world.entities.get(id, "bounds"),
        facing
      )
    : undefined;
};

// Every port whose tile `point` is on, and the processor it belongs to.
export const portsAt = (
  world: World,
  point: Pos
): { id: EntityId; port: keyof Ports }[] => {
  const tile = vector.floor(point);
  // Wide enough to reach a processor standing beside a port outside it.
  return world.lookup
    .overlapping(point, unsafeBounds([3, 3]))
    .flatMap(occupant => {
      if (occupant.domain !== "entity") return [];
      const ports = portsOfEntity(world, occupant.id);
      return ports == null
        ? []
        : typedKeys(ports)
            .filter(port =>
              pipe(ports[port], vector.floor, vector.equals(tile))
            )
            .map(port => ({ id: occupant.id, port }));
    });
};
