import { typedKeys } from "niall-utils/data";
import { Vector } from "vectyped/classes";

import type { Bounds } from "../geometry/bounds/types.ts";
import { facingToVec, turnsOf, type Facing } from "../geometry/facing.ts";
import type { EntityId } from "../world/entity/types.ts";
import type { World } from "../world/index.ts";

/** Where a building's belts meet it, as the centres of the tiles they use. */
export interface Ports {
  /** The tile items are taken in from. */
  input: Vector<2>;
  /** The tile just outside the building, which items are put down on. */
  output: Vector<2>;
}

/**
 * The ports of a building of `bounds` at `position`. Facing right, they are in
 * the top row, in on the left and out on the right, and they turn with it.
 */
export const portsOf = (
  position: Vector<2>,
  { width, height }: Bounds,
  facing: Facing
): Ports => {
  // A clockwise quarter turn about the centre takes (x, y) to (-y, x).
  const turn = (offset: Vector<2>) => {
    let turned = offset;
    for (let i = 0; i < turnsOf(facing); i++) {
      turned = Vector.create(-turned.y(), turned.x());
    }
    return turned.add(position);
  };

  return {
    input: turn(Vector.create(0.5 - width / 2, 0.5 - height / 2)),
    output: turn(Vector.create(width / 2 - 0.5, 0.5 - height / 2)).add(
      facingToVec[facing]
    ),
  };
};

/** The ports of the processor `id`, a building or a site, if it is one. */
export const portsOfEntity = (
  world: World,
  id: EntityId
): Ports | undefined => {
  const facing =
    world.entities.optGet(id, "facing") ??
    world.entities.optGet(id, "result")?.facing;
  return world.entities.optGet(id, "process") != null && facing != null
    ? portsOf(
        world.entities.get(id, "position"),
        world.entities.get(id, "bounds"),
        facing
      )
    : undefined;
};

/** Every port whose tile `point` is on, and the processor it belongs to. */
export const portsAt = (
  world: World,
  point: Vector<2>
): { id: EntityId; port: keyof Ports }[] => {
  const tile = point.copy().floor();
  // Wide enough to reach a processor standing beside a port outside it.
  return world.lookup
    .overlapping(point, { width: 3, height: 3 })
    .flatMap(occupant => {
      if (occupant.domain !== "entity") return [];
      const ports = portsOfEntity(world, occupant.id);
      return ports == null
        ? []
        : typedKeys(ports)
            .filter(port => ports[port].copy().floor().equals(tile))
            .map(port => ({ id: occupant.id, port }));
    });
};
