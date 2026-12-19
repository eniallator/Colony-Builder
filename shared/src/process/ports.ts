import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { unsafeBounds, type Bounds } from "../geometry/bounds/types.ts";
import { facingOf, facingToVec, type Facing } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import type { EntityId } from "../world/entity/types.ts";
import type { World } from "../world/index.ts";
import type { PortKind, PortSpot } from "./types.ts";

// A port of a building, as the world has it.
export interface Port {
  kind: PortKind;
  // The edge of the building it is on, which items pass through.
  side: Facing;
  // The centre of the tile of the building it is on.
  inside: Pos;
}

// The centre of the tile beside a port's, outside the building: where belts meet it.
export const outsideOf = ({ inside, side }: Port): Pos =>
  vector.add(inside, facingToVec[side]);

// The port of `kind` at `spot` of a building standing at `position`.
export const portAtSpot = (
  position: Pos,
  bounds: Bounds,
  { tile, side }: PortSpot,
  kind: PortKind
): Port => ({
  kind,
  side,
  inside: pipe(
    tile,
    vector.add(0.5),
    // The corner of the building's top left tile.
    vector.add(vector.sub(position, vector.divide(bounds, 2)))
  ),
});

// The ports of the building `id`, wherever it stands.
export const portsOfEntity = (world: World, id: EntityId): Port[] => {
  const ports = world.entities.optGet(id, "ports");
  if (ports == null) return [];

  const position = world.entities.get(id, "position");
  const bounds = world.entities.get(id, "bounds");
  const { inputs, output } = ports;
  return [
    ...inputs.map(spot => portAtSpot(position, bounds, spot, "input")),
    ...(output != null ? [portAtSpot(position, bounds, output, "output")] : []),
  ];
};

/**
 * The spot on the edge of a building which is nearest `point`, or nothing if
 * that is the building's centre, where no edge is nearer.
 */
export const portSpotNear = (
  position: Pos,
  bounds: Bounds,
  point: Pos
): PortSpot | undefined => {
  const half = vector.divide(bounds, 2);
  const offset = vector.sub(point, position);
  // Scaled so that every edge is as far from the centre.
  const side = facingOf(vector.divide(offset, half));
  if (side == null) return undefined;

  const direction = facingToVec[side];
  const last = vector.sub(bounds, 1);
  // Along the axis the edge faces, the tile is pinned to that edge.
  const tile = pipe(
    offset,
    vector.add(half),
    vector.floor,
    vector.clamp(
      vector.multiply(vector.max(direction, 0), last),
      vector.add(last, vector.multiply(vector.min(direction, 0), last))
    )
  );
  return { tile, side };
};

// Every port whose working tile `point` is on, and the building it belongs to:
// the inside tile of an input, which takes items from it, and the outside tile
// of an output, which puts them down on it.
export const portsAt = (
  world: World,
  point: Pos
): { id: EntityId; port: Port }[] => {
  const tile = vector.floor(point);
  // Wide enough to reach a building standing beside a port outside it.
  return world.lookup
    .overlapping(point, unsafeBounds([3, 3]))
    .flatMap(occupant => {
      if (occupant.domain !== "entity") return [];
      return portsOfEntity(world, occupant.id)
        .filter(port =>
          pipe(
            port.kind === "input" ? port.inside : outsideOf(port),
            vector.floor,
            vector.equals(tile)
          )
        )
        .map(port => ({ id: occupant.id, port }));
    });
};
