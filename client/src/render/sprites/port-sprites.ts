import {
  FACINGS,
  facingToVec,
  portsOf,
  type Bounds,
  type Facing,
  type Ports,
  type Pos,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { vector } from "vectyped/functional";

const portKinds = tuple("input", "output") satisfies readonly (keyof Ports)[];

/** The sprite of a building's `kind` of port, when it faces `facing`. */
export const portSpriteName = (kind: keyof Ports, facing: Facing): string =>
  `port_${kind}_${facing}`;

export const portSpriteNames = portKinds.flatMap(kind =>
  FACINGS.map(facing => portSpriteName(kind, facing))
);

/**
 * The port sprites to draw over a building of `bounds` at `position`, each
 * with the centre of the tile of the building it covers.
 */
export const portSpritesOf = (
  position: Pos,
  bounds: Bounds,
  facing: Facing
): { name: string; centre: Pos }[] => {
  const { input, output } = portsOf(position, bounds, facing);
  // The output port's tile is outside the building, a step on from its art.
  const centres = {
    input,
    output: vector.sub(output, facingToVec[facing]),
  };
  return portKinds.map(kind => ({
    name: portSpriteName(kind, facing),
    centre: centres[kind],
  }));
};
