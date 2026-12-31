import { typedKeys } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../../config/index.ts";
import {
  posToCornerPos,
  TILE_BOUNDS,
  type Bounds,
} from "../../geometry/bounds/index.ts";
import { FACINGS, facingToVec, type Facing } from "../../geometry/facing.ts";
import type { Pos } from "../../geometry/pos.ts";
import {
  conduitHead,
  conduitLegsBetween,
  conduitSpan,
  splitConduit,
  structureBoundsOf,
} from "./helpers.ts";
import { conduitTypes, type ConduitData } from "./types.ts";

const [conduit] = conduitTypes;
const stepsOf = (tiles: number) =>
  tiles * defaultWorldConfig.world.subTileSideLength;
const belt = (facing: Facing, tiles: number): ConduitData => ({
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

  it("is a single tile for a pump", () => {
    expect(structureBoundsOf("pump", { facing: FACINGS[0] })).toEqual(
      TILE_BOUNDS
    );
  });

  it.each(typedKeys(defaultWorldConfig.structures.bounds))(
    "is the size the config gives a %s",
    type => {
      expect(structureBoundsOf(type, undefined)).toEqual(
        defaultWorldConfig.structures.bounds[type]
      );
    }
  );

  it.each(
    conduitTypes.flatMap(type => FACINGS.map(facing => [type, facing] as const))
  )("is as long as a %s along it (%s)", (type, facing) => {
    expect(structureBoundsOf(type, belt(facing, tiles))).toEqual(
      worldPosOf(facing, tiles, 1)
    );
  });
});

describe("conduitHead", () => {
  const tiles = 3;
  const position: Pos = [2, 5];

  it.each(FACINGS)("has the whole belt running from it, facing %s", facing => {
    const data = belt(facing, tiles);
    const head = conduitHead(position, data);

    for (let tile = 0; tile < tiles; tile++) {
      const point = pipe(
        facingToVec[facing],
        vector.multiply(tile),
        vector.add(head)
      );
      const bounds = structureBoundsOf(conduit, data);
      expect(covers({ position, bounds }, point)).toBe(true);
    }
  });
});

describe("conduitSpan", () => {
  const tiles = 4;
  const position: Pos = [2, 5];

  it.each(FACINGS)("is the whole belt from end to end (%s)", facing => {
    const data = belt(facing, tiles);
    const span = conduitSpan(conduitHead(position, data), facing, 0, tiles);

    expect(span.position).toEqual(position);
    expect(span.bounds).toEqual(structureBoundsOf(conduit, data));
  });

  it.each(FACINGS)("covers only the tiles it is given (%s)", facing => {
    const head = conduitHead(position, belt(facing, tiles));
    const span = conduitSpan(head, facing, 1, tiles - 1);
    const at = (tile: number) =>
      pipe(facingToVec[facing], vector.multiply(tile), vector.add(head));

    expect(covers(span, at(0))).toBe(false);
    expect(covers(span, at(1))).toBe(true);
    expect(covers(span, at(tiles - 2))).toBe(true);
    expect(covers(span, at(tiles - 1))).toBe(false);
  });
});

describe("conduitLegsBetween", () => {
  // A tile well inside a region, so no leg is cut.
  const start: Pos = [2.25, 3.75];
  const tilesOf = (leg: { pieces: { data: ConduitData }[] }) =>
    leg.pieces.reduce((sum, { data }) => sum + data.length, 0) /
    defaultWorldConfig.world.subTileSideLength;

  const legsOf = (from: Facing, to: Facing, end: Pos) =>
    conduitLegsBetween(start, end, { from, to })?.map(leg => ({
      facing: leg.facing,
      head: leg.head,
      tiles: tilesOf(leg),
    }));

  it.each(FACINGS)("is one tile facing %s where the run stays put", facing => {
    expect(legsOf(facing, facing, [2.75, 3.25])).toEqual([
      { facing, head: [2.5, 3.5], tiles: 1 },
    ]);
  });

  it.each([
    ["right", [6.5, 3.5], 5],
    ["left", [0.5, 3.5], 3],
    ["down", [2.5, 6.5], 4],
    ["up", [2.5, 0.5], 4],
  ] satisfies [Facing, Pos, number][])(
    "is one stretch which faces %s along a line, ends included",
    (facing, end, tiles) => {
      expect(legsOf(facing, facing, end)).toEqual([
        { facing, head: [2.5, 3.5], tiles },
      ]);
    }
  );

  it.each([
    ["right", "down", [5.5, 6.5], [5.5, 3.5], 3, 4],
    ["left", "up", [0.5, 0.5], [0.5, 3.5], 2, 4],
    ["down", "right", [5.5, 6.5], [2.5, 6.5], 3, 4],
    ["up", "left", [0.5, 0.5], [2.5, 0.5], 3, 3],
  ] satisfies [Facing, Facing, Pos, Pos, number, number][])(
    "goes %s then %s, the second stretch starting at the corner",
    (from, to, end, corner, before, after) => {
      expect(legsOf(from, to, end)).toEqual([
        { facing: from, head: [2.5, 3.5], tiles: before },
        { facing: to, head: corner, tiles: after },
      ]);
    }
  );

  it("turns into an end which is the corner itself", () => {
    expect(legsOf("right", "down", [5.5, 3.5])).toEqual([
      { facing: "right", head: [2.5, 3.5], tiles: 3 },
      { facing: "down", head: [5.5, 3.5], tiles: 1 },
    ]);
  });

  it("crosses over halfway between ends which face the same way", () => {
    expect(legsOf("right", "right", [6.5, 1.5])).toEqual([
      { facing: "right", head: [2.5, 3.5], tiles: 2 },
      { facing: "up", head: [4.5, 3.5], tiles: 2 },
      { facing: "right", head: [4.5, 1.5], tiles: 3 },
    ]);
  });

  it("crosses over nearer the end of an odd distance, up or down too", () => {
    expect(legsOf("down", "down", [4.5, 6.5])).toEqual([
      { facing: "down", head: [2.5, 3.5], tiles: 2 },
      { facing: "right", head: [2.5, 5.5], tiles: 2 },
      { facing: "down", head: [4.5, 5.5], tiles: 2 },
    ]);
  });

  it.each([
    ["the ends face opposite ways", "right", "left", [6.5, 3.5]],
    ["a line runs backwards", "right", "right", [0.5, 3.5]],
    ["a corner is behind the start", "right", "down", [0.5, 6.5]],
    ["a corner is on the start", "right", "down", [2.5, 6.5]],
    ["a corner is past the end", "right", "down", [6.5, 0.5]],
    ["there's no room to cross over", "right", "right", [2.5, 6.5]],
  ] satisfies [string, Facing, Facing, Pos][])(
    "has no route where %s",
    (_name, from, to, end) => {
      expect(legsOf(from, to, end)).toBeUndefined();
    }
  );

  it("cuts a stretch where it crosses a region edge", () => {
    const edge = defaultWorldConfig.world.regionSideLength;
    const legs = conduitLegsBetween([edge - 1.5, 3.5], [edge + 1.5, 3.5], {
      from: "right",
      to: "right",
    });

    expect(legs?.[0]?.pieces).toHaveLength(2);
    expect(tilesOf(legs?.[0] ?? { pieces: [] })).toBe(4);
  });
});

describe("splitConduit", () => {
  const boundary = defaultWorldConfig.world.regionSideLength;
  const across = defaultWorldConfig.world.regionSideLength / 2;
  // The centre of a belt of `tiles` tiles, running along its axis from `start`.
  const centreOf = (facing: Facing, start: number, tiles: number) =>
    worldPosOf(facing, start + tiles / 2, across);

  it.each(FACINGS)(
    "leaves a belt that stays in one region whole (%s)",
    facing => {
      const centre = centreOf(facing, boundary - 3, 2);

      expect(splitConduit(centre, facing, 2)).toEqual([
        { worldPos: centre, data: belt(facing, 2) },
      ]);
    }
  );

  it.each(FACINGS)("cuts a belt exactly at the boundary (%s)", facing => {
    const pieces = splitConduit(centreOf(facing, boundary - 4, 6), facing, 6);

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

    const pieces = splitConduit(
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
