import { getWorldConfig, type Pos, type Tile } from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { clamp } from "niall-utils/math";

import { fbm, seededNoise } from "./noise.ts";
import { createShareAt } from "./share.ts";

export const stoneOres = tuple(
  "iron_deposit",
  "copper_deposit"
) satisfies Tile[];

export type StoneTile = "stone" | (typeof stoneOres)[number];

/**
 * Stone comes as winding worms. Where the vein noise crosses zero it traces a
 * line, and stone hugs that line: wide where the noise is flat, pinched where
 * it is steep. A slower noise decides where worms exist at all and fades them
 * out into tapered ends.
 *
 * Every tile gets a height: 1 on a worm's centreline at full strength, falling
 * to 0 at its edge. Stone is anywhere above `stoneHeight`, and ore only where
 * the height is high, so it runs along the middle of the strongest stretches.
 *
 * Which ore a worm carries comes from another slow noise, sampled where the
 * ore is. It varies much more slowly than a worm winds, so a worm usually
 * keeps one ore along its length and neighbouring worms can differ.
 */

export const createStoneAt = (
  seed: string
): ((pos: Pos) => StoneTile | undefined) => {
  const {
    vein: veinShape,
    presence: presenceShape,
    oreKind: oreKindShape,
    oreSampleSide,
    oreSampleStep,
    veinWidth,
    presenceStart,
    presenceFull,
    stoneHeight,
    oreHeight,
  } = getWorldConfig().generation.stone;
  const vein = seededNoise(seed, "stone-vein");
  const presence = seededNoise(seed, "stone-presence");
  const oreAt = createShareAt(
    seededNoise(seed, "stone-ore-kind"),
    oreKindShape,
    { side: oreSampleSide, step: oreSampleStep },
    stoneOres.length
  );

  return pos => {
    const strength = clamp(
      (fbm(presence, pos, presenceShape) - presenceStart) /
        (presenceFull - presenceStart),
      0,
      1
    );

    if (strength === 0) return undefined;

    const height =
      (1 - Math.abs(fbm(vein, pos, veinShape)) / veinWidth) * strength;

    if (height >= oreHeight) return stoneOres[oreAt(pos)];
    return height >= stoneHeight ? "stone" : undefined;
  };
};
