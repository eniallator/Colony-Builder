import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { unsafeBounds } from "../geometry/bounds/types.ts";
import { facingToVec, type Facing } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import type { EntityId } from "../world/entity/types.ts";
import type { World } from "../world/index.ts";

export type PortKind = "input" | "output";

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

// The ports of the building `id`, wherever it stands.
export const portsOfEntity = (world: World, id: EntityId): Port[] => {
  const ports = world.entities.optGet(id, "ports");
  if (ports == null) return [];

  // The corner of the building's top left tile.
  const corner = vector.sub(
    world.entities.get(id, "position"),
    vector.divide(world.entities.get(id, "bounds"), 2)
  );
  const { inputs, output } = ports;
  return [
    ...inputs.map(spot => ({ spot, kind: "input" as const })),
    ...(output != null ? [{ spot: output, kind: "output" as const }] : []),
  ].map(({ spot: { tile, side }, kind }) => ({
    kind,
    side,
    inside: pipe(tile, vector.add(0.5), vector.add(corner)),
  }));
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
