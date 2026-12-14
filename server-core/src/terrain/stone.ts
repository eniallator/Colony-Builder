import { getDataConfig, type Pos, type Tile } from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { clamp } from "niall-utils/math";
import { vector } from "vectyped/functional";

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
  } = getDataConfig().generation.stone;
  const vein = seededNoise(seed, "stone-vein");
  const presence = seededNoise(seed, "stone-presence");
  const oreKind = seededNoise(seed, "stone-ore-kind");
  const oreKindAt = (pos: Pos) => fbm(oreKind, pos, oreKindShape);

  const samples = Array.from({ length: oreSampleSide ** 2 }, (_, i) => {
    const cell: Pos = [i % oreSampleSide, Math.floor(i / oreSampleSide)];
    return oreKindAt(
      pipe(cell, vector.sub(oreSampleSide / 2), vector.multiply(oreSampleStep))
    );
  }).sort((a, b) => a - b);

  const bucket = (i: number) =>
    Math.floor((i * stoneOres.length) / samples.length);
  const cuts = samples.filter((_, i) => i > 0 && bucket(i) > bucket(i - 1));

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

    if (height >= oreHeight) {
      const kind = oreKindAt(pos);
      return stoneOres[cuts.reduce((n, cut) => n + (kind >= cut ? 1 : 0), 0)];
    }
    return height >= stoneHeight ? "stone" : undefined;
  };
};
