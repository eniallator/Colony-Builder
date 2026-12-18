import { typedKeys } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../../config/index.ts";
import { posToCornerPos, type Bounds } from "../../geometry/bounds/index.ts";
import { FACINGS, facingToVec, type Facing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import {
  conveyorHead,
  conveyorLegsBetween,
  conveyorSpan,
  splitConveyor,
  structureBoundsOf,
} from "./helpers.ts";
import type { ConveyorData } from "./types.ts";

const stepsOf = (tiles: number) =>
  tiles * defaultDataConfig.world.subTileSideLength;
const belt = (facing: Facing, tiles: number): ConveyorData => ({
  facing,
  length: stepsOf(tiles),
});

const isHorizontal = (facing: Facing) => facingToVec[facing][0] !== 0;

// Where a position along and across a belt's axis is in the world.
const worldPosOf = (facing: Facing, along: number, across: number): Pos =>
  isHorizontal(facing) ? [along, across] : [across, along];

const covers = (
  { position, bounds }: { position: Pos; bounds: Bounds },
  point: Pos
) => vector.inBounds(point, bounds, posToCornerPos(position, bounds));

describe("structureBoundsOf", () => {
  const tiles = 3;

  it.each(typedKeys(defaultDataConfig.structures.bounds))(
    "is the size the config gives a %s",
    type => {
      expect(structureBoundsOf(type, undefined)).toEqual(
        defaultDataConfig.structures.bounds[type]
      );
    }
  );

  it.each(FACINGS)("is as long as a belt along it (%s)", facing => {
    expect(structureBoundsOf("conveyor", belt(facing, tiles))).toEqual(
      worldPosOf(facing, tiles, 1)
    );
  });
});

describe("conveyorHead", () => {
  const tiles = 3;
  const position: Pos = [2, 5];

  it.each(FACINGS)("has the whole belt running from it, facing %s", facing => {
    const data = belt(facing, tiles);
    const head = conveyorHead(position, data);

    for (let tile = 0; tile < tiles; tile++) {
      const point = pipe(
        facingToVec[facing],
        vector.multiply(tile),
        vector.add(head)
      );
      const bounds = structureBoundsOf("conveyor", data);
      expect(covers({ position, bounds }, point)).toBe(true);
    }
  });
});

describe("conveyorSpan", () => {
  const tiles = 4;
  const position: Pos = [2, 5];

  it.each(FACINGS)("is the whole belt from end to end (%s)", facing => {
    const data = belt(facing, tiles);
    const span = conveyorSpan(conveyorHead(position, data), facing, 0, tiles);

    expect(span.position).toEqual(position);
    expect(span.bounds).toEqual(structureBoundsOf("conveyor", data));
  });

  it.each(FACINGS)("covers only the tiles it is given (%s)", facing => {
    const head = conveyorHead(position, belt(facing, tiles));
    const span = conveyorSpan(head, facing, 1, tiles - 1);
    const at = (tile: number) =>
      pipe(facingToVec[facing], vector.multiply(tile), vector.add(head));

    expect(covers(span, at(0))).toBe(false);
    expect(covers(span, at(1))).toBe(true);
    expect(covers(span, at(tiles - 2))).toBe(true);
    expect(covers(span, at(tiles - 1))).toBe(false);
  });
});

describe("conveyorLegsBetween", () => {
  // A tile well inside a region, so no leg is cut.
  const start: Pos = [2.25, 3.75];
  const tilesOf = (leg: { belts: { data: ConveyorData }[] }) =>
    leg.belts.reduce((sum, { data }) => sum + data.length, 0) /
    defaultDataConfig.world.subTileSideLength;

  it("is one tile facing right where the run doesn't leave its tile", () => {
    const legs = conveyorLegsBetween(start, [2.75, 3.25]);

    expect(legs).toHaveLength(1);
    expect(legs[0]?.facing).toBe("right");
    expect(legs[0]?.head).toEqual([2.5, 3.5]);
    expect(tilesOf(legs[0] ?? { belts: [] })).toBe(1);
  });

  it.each([
    ["right", [6.5, 3.5], 5],
    ["left", [0.5, 3.5], 3],
    ["down", [2.5, 6.5], 4],
    ["up", [2.5, 0.5], 4],
  ] satisfies [Facing, Pos, number][])(
    "is one stretch which faces %s along a line, ends included",
    (facing, end, tiles) => {
      const legs = conveyorLegsBetween(start, end);

      expect(legs.map(leg => leg.facing)).toEqual([facing]);
      expect(legs[0]?.head).toEqual([2.5, 3.5]);
      expect(tilesOf(legs[0] ?? { belts: [] })).toBe(tiles);
    }
  );

  it.each([
    ["right", "down", [5.5, 6.5]],
    ["left", "up", [0.5, 0.5]],
  ] satisfies [Facing, Facing, Pos][])(
    "goes %s then %s, the second stretch starting at the corner",
    (along, then, end) => {
      const [first, second] = conveyorLegsBetween(start, end);

      expect([first?.facing, second?.facing]).toEqual([along, then]);
      expect(first?.head).toEqual([2.5, 3.5]);
      // The corner is in the column of the end and the row of the start.
      expect(second?.head).toEqual([pipe(end, vector.floor)[0] + 0.5, 3.5]);
    }
  );

  it("shares no tile between the stretches, and ends on the end's tile", () => {
    const end: Pos = [5.5, 6.5];
    const [first, second] = conveyorLegsBetween(start, end);
    const tilesAlong = (leg: typeof first) => tilesOf(leg ?? { belts: [] });

    // From the start across to just short of the corner, then down to the end.
    expect(tilesAlong(first)).toBe(3);
    expect(tilesAlong(second)).toBe(4);
  });

  it("cuts a stretch where it crosses a region edge", () => {
    const edge = defaultDataConfig.world.regionSideLength;
    const [leg] = conveyorLegsBetween([edge - 1.5, 3.5], [edge + 1.5, 3.5]);

    expect(leg?.belts).toHaveLength(2);
    expect(tilesOf(leg ?? { belts: [] })).toBe(4);
  });
});

describe("splitConveyor", () => {
  const boundary = defaultDataConfig.world.regionSideLength;
  const across = defaultDataConfig.world.regionSideLength / 2;
  // The centre of a belt of `tiles` tiles, running along its axis from `start`.
  const centreOf = (facing: Facing, start: number, tiles: number) =>
    worldPosOf(facing, start + tiles / 2, across);

  it.each(FACINGS)(
    "leaves a belt that stays in one region whole (%s)",
    facing => {
      const centre = centreOf(facing, boundary - 3, 2);

      expect(splitConveyor(centre, facing, 2)).toEqual([
        { worldPos: centre, data: belt(facing, 2) },
      ]);
    }
  );

  it.each(FACINGS)("cuts a belt exactly at the boundary (%s)", facing => {
    const pieces = splitConveyor(centreOf(facing, boundary - 4, 6), facing, 6);

    expect(pieces).toHaveLength(2);
    expect(pieces).toEqual(
      expect.arrayContaining([
        { worldPos: centreOf(facing, boundary - 4, 4), data: belt(facing, 4) },
        { worldPos: centreOf(facing, boundary, 2), data: belt(facing, 2) },
      ])
    );
  });

  it.each(FACINGS)("keeps the whole length across the cuts (%s)", facing => {
    const tiles = 2.5 * boundary;

    const pieces = splitConveyor(
      centreOf(facing, boundary - 4, tiles),
      facing,
      tiles
    );

    expect(pieces.reduce((sum, { data }) => sum + data.length, 0)).toBe(
      stepsOf(tiles)
    );
    for (const { data } of pieces) {
      expect(data.length).toBeLessThanOrEqual(stepsOf(boundary));
    }
  });
});
