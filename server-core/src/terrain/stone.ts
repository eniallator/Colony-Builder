import { getDataConfig, type Tile } from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { clamp } from "niall-utils/math";

import { fbm, seededNoise } from "./noise.ts";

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
 * to 0 at its edge. Stone is anywhere above `STONE_HEIGHT`, and ore only where
 * the height is high, so it runs along the middle of the strongest stretches.
 *
 * Which ore a worm carries comes from another slow noise, sampled where the
 * ore is. It varies much more slowly than a worm winds, so a worm usually
 * keeps one ore along its length and neighbouring worms can differ. The noise
 * clusters around zero, so it is cut at its own quantiles (measured over a
 * wide sample of the seed's world) rather than at even steps, giving every ore
 * in `stoneOres` the same share.
 */

export const createStoneAt = (
  seed: string
): ((x: number, y: number) => StoneTile | undefined) => {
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
  } = getDataConfig().generation.stone;
  const vein = seededNoise(seed, "stone-vein");
  const presence = seededNoise(seed, "stone-presence");
  const oreKind = seededNoise(seed, "stone-ore-kind");
  const oreKindAt = (x: number, y: number) => fbm(oreKind, x, y, oreKindShape);

  const samples = Array.from({ length: oreSampleSide ** 2 }, (_, i) =>
    oreKindAt(
      ((i % oreSampleSide) - oreSampleSide / 2) * oreSampleStep,
      (Math.floor(i / oreSampleSide) - oreSampleSide / 2) * oreSampleStep
    )
  ).sort((a, b) => a - b);

  const bucket = (i: number) =>
    Math.floor((i * stoneOres.length) / samples.length);
  const cuts = samples.filter((_, i) => i > 0 && bucket(i) > bucket(i - 1));

  return (x, y) => {
    const strength = clamp(
      (fbm(presence, x, y, presenceShape) - presenceStart) /
        (presenceFull - presenceStart),
      0,
      1
    );

    if (strength === 0) return undefined;

    const height =
      (1 - Math.abs(fbm(vein, x, y, veinShape)) / veinWidth) * strength;

    if (height >= oreHeight) {
      const kind = oreKindAt(x, y);
      return stoneOres[cuts.reduce((n, cut) => n + (kind >= cut ? 1 : 0), 0)];
    }
    return height >= stoneHeight ? "stone" : undefined;
  };
};
