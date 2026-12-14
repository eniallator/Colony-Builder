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
) =>
  vector.inBounds(
    point,
    [bounds.width, bounds.height],
    posToCornerPos(position, bounds)
  );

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
    const { width, height } = structureBoundsOf(
      "conveyor",
      belt(facing, tiles)
    );

    expect([width, height]).toEqual(worldPosOf(facing, tiles, 1));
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
