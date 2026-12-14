import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import {
  encFacing,
  facingOf,
  FACINGS,
  facingToVec,
  turnedFacing,
  turnsOf,
  type Facing,
} from "./facing.ts";

const perpendicularTo = (facing: Facing) =>
  FACINGS.find(
    other => vector.dot(facingToVec[other], facingToVec[facing]) === 0
  ) ?? raise(new Error("No perpendicular facing"));

describe("facingToVec", () => {
  it.each(FACINGS)("is a unit vector along an axis for %s", facing => {
    const [x, y] = facingToVec[facing];

    expect(Math.abs(x) + Math.abs(y)).toBe(1);
  });

  it("is different for every facing", () => {
    const keys = FACINGS.map(facing => facingToVec[facing].join());

    expect(new Set(keys).size).toBe(FACINGS.length);
  });
});

describe("facingOf", () => {
  it.each(FACINGS)("recovers %s whatever the vector's length", facing => {
    for (const length of [0.001, 0.4, 1, 250]) {
      expect(facingOf(vector.multiply(facingToVec[facing], length))).toBe(
        facing
      );
    }
  });

  it.each(FACINGS)("recovers %s from a vector leaning off its axis", facing => {
    const lean = vector.multiply(facingToVec[perpendicularTo(facing)], 0.5);

    expect(facingOf(vector.add(facingToVec[facing], lean))).toBe(facing);
  });

  it("is undefined for a zero vector", () => {
    expect(facingOf([0, 0])).toBeUndefined();
  });

  describe("at 45 degrees", () => {
    // Every diagonal: a facing paired with a facing perpendicular to it.
    const DIAGONALS = FACINGS.flatMap(first =>
      FACINGS.filter(
        second => vector.dot(facingToVec[first], facingToVec[second]) === 0
      ).map((second): [Facing, Facing] => [first, second])
    );
    // Whole and fractional lengths, where rounding lands differently.
    const LENGTHS = Array.from({ length: 400 }, (_, i) => i + 1).flatMap(
      length => [length, length * 0.37]
    );
    const diagonal = (first: Facing, second: Facing, length = 1) =>
      pipe(
        facingToVec[first],
        vector.add(facingToVec[second]),
        vector.multiply(length)
      );

    it.each(DIAGONALS)(
      "gives an exact diagonal between %s and %s to the earlier facing",
      (first, second) => {
        const earlier = FACINGS.find(
          facing => facing === first || facing === second
        );

        const wrong = LENGTHS.filter(
          length => facingOf(diagonal(first, second, length)) !== earlier
        );

        expect(wrong).toEqual([]);
      }
    );

    it.each(DIAGONALS)(
      "picks the nearer of %s and %s once it leans either way",
      (first, second) => {
        const lean = 1.001;

        const wrong = LENGTHS.filter(length => {
          const towardsFirst = pipe(
            facingToVec[first],
            vector.multiply(lean),
            vector.add(facingToVec[second]),
            vector.multiply(length)
          );
          const towardsSecond = pipe(
            facingToVec[second],
            vector.multiply(lean),
            vector.add(facingToVec[first]),
            vector.multiply(length)
          );

          return (
            facingOf(towardsFirst) !== first ||
            facingOf(towardsSecond) !== second
          );
        });

        expect(wrong).toEqual([]);
      }
    );
  });
});

describe("turnsOf and turnedFacing", () => {
  it.each(FACINGS)("takes right round to %s in turnsOf turns", facing => {
    expect(turnedFacing("right", turnsOf(facing))).toBe(facing);
  });

  it.each(FACINGS)(
    "goes round the same whichever way it is counted",
    facing => {
      expect(turnedFacing(facing, FACINGS.length)).toBe(facing);
      expect(turnedFacing(facing, -FACINGS.length)).toBe(facing);
      expect(turnedFacing(facing)).toBe(
        turnedFacing(facing, 1 - FACINGS.length)
      );
    }
  );

  it("turns clockwise a quarter at a time by default", () => {
    const turned = FACINGS.map(facing => turnedFacing(facing));

    expect(turned).toEqual([...FACINGS.slice(1), ...FACINGS.slice(0, 1)]);
  });

  it("throws for a turn which is no number", () => {
    expect(() => turnedFacing("right", NaN)).toThrow();
  });
});

describe("encFacing", () => {
  it("rejects anything else", () => {
    expect(encFacing.guard("not a facing")).toBe(false);
    expect(encFacing.guard(0)).toBe(false);
  });

  it.each(FACINGS)("round-trips %s", facing => {
    expect(encFacing.decode(encFacing.encode(facing))).toBe(facing);
  });
});
