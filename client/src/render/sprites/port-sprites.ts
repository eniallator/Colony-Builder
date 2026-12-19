import {
  buildingTiers,
  FACINGS,
  turnedFacing,
  type BuildingTier,
  type Facing,
  type Port,
  type PortKind,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

const portKinds = tuple("input", "output") satisfies readonly PortKind[];

// The sprite of a `kind` of port of a `tier`, when items pass through it going
// `facing`.
export const portSpriteName = (
  tier: BuildingTier,
  kind: PortKind,
  facing: Facing
): string => `port_${tier}_${kind}_${facing}`;

export const portSpriteNames = buildingTiers.flatMap(tier =>
  portKinds.flatMap(kind =>
    FACINGS.map(facing => portSpriteName(tier, kind, facing))
  )
);

// The sprite to draw over a port, which covers its tile of the building.
export const portSpriteOf = (
  tier: BuildingTier,
  { kind, side }: Port
): string =>
  // Items go in from its side, so away from it, and out the way it faces.
  portSpriteName(tier, kind, kind === "input" ? turnedFacing(side, 2) : side);
