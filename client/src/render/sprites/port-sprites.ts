import {
  FACINGS,
  turnedFacing,
  type Facing,
  type Port,
  type PortKind,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

const portKinds = tuple("input", "output") satisfies readonly PortKind[];

// The sprite of a `kind` of port, when items pass through it going `facing`.
export const portSpriteName = (kind: PortKind, facing: Facing): string =>
  `port_${kind}_${facing}`;

export const portSpriteNames = portKinds.flatMap(kind =>
  FACINGS.map(facing => portSpriteName(kind, facing))
);

// The sprite to draw over a port, which covers its tile of the building.
export const portSpriteOf = ({ kind, side }: Port): string =>
  // Items go in from its side, so away from it, and out the way it faces.
  portSpriteName(kind, kind === "input" ? turnedFacing(side, 2) : side);
