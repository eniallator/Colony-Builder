import {
  conduitTypes,
  defaultWorldConfig,
  FACINGS,
  facingToVec,
  StructureStore,
  TileIndex,
  type ConduitData,
  type ConduitType,
  type Facing,
  type Pos,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { conduitBend } from "./conduit-bend.ts";

const [conduit] = conduitTypes;
const belt = (facing: Facing, tiles: number): ConduitData => ({
  facing,
  length: tiles * defaultWorldConfig.world.regionSideLength,
});

const perpendicularsOf = (facing: Facing) =>
  FACINGS.filter(
    other => vector.dot(facingToVec[other], facingToVec[facing]) === 0
  );

describe("conduitBend", () => {
  const head: Pos = [
    defaultWorldConfig.world.regionSideLength / 2 + 0.5,
    defaultWorldConfig.world.regionSideLength / 2 + 0.5,
  ];
  const tiles = 2;

  // The centre of a belt whose first tile is centred on `anchor`.
  const centreOf = (facing: Facing, anchor: Pos, length: number) =>
    pipe(
      facingToVec[facing],
      vector.multiply((length - 1) / 2),
      vector.add(anchor)
    );

  const storeWith = (...belts: [Facing, Pos, number][]) => {
    const store = new StructureStore(new TileIndex());
    for (const [facing, anchor, length] of belts) {
      store.addStructureAt(centreOf(facing, anchor, length), {
        type: conduit,
        data: belt(facing, length),
      });
    }
    return store;
  };

  const headOf = (facing: Facing, type: ConduitType = conduit) => ({
    type,
    worldPos: centreOf(facing, head, tiles),
    data: belt(facing, tiles),
  });

  // A belt of `tiles` tiles whose last tile is directly behind the head.
  const feederInto = (
    facing: Facing,
    feeding: Facing
  ): [Facing, Pos, number] => [
    feeding,
    pipe(head, vector.sub(vector.multiply(facingToVec[feeding], tiles))),
    tiles,
  ];

  it.each(FACINGS)("runs straight with nothing behind it (%s)", facing => {
    const store = storeWith([facing, head, tiles]);

    expect(conduitBend(store, headOf(facing))).toBeNull();
  });

  it.each(FACINGS)("runs straight when fed straight on (%s)", facing => {
    const store = storeWith([facing, head, tiles], feederInto(facing, facing));

    expect(conduitBend(store, headOf(facing))).toBeNull();
  });

  it.each(FACINGS)("bends when fed from the side (%s)", facing => {
    for (const feeding of perpendicularsOf(facing)) {
      const store = storeWith(
        [facing, head, tiles],
        feederInto(facing, feeding)
      );

      expect(conduitBend(store, headOf(facing))).not.toBeNull();
    }
  });

  it.each(FACINGS)(
    "bends to opposite sides for opposite feeders (%s)",
    facing => {
      const [one, two] = perpendicularsOf(facing).map(feeding =>
        conduitBend(
          storeWith([facing, head, tiles], feederInto(facing, feeding)),
          headOf(facing)
        )
      );

      expect(one).not.toBe(two);
    }
  );

  it("isn't bent by a feeder of another type", () => {
    const other =
      conduitTypes.find(type => type !== conduit) ??
      raise(new Error("Only one type of conduit exists"));
    const store = storeWith(["up", head, tiles], feederInto("up", "right"));

    expect(conduitBend(store, headOf("up", other))).toBeNull();
  });

  it("turns anticlockwise when fed from its left", () => {
    // Travelling up the screen, the left is where a rightwards belt comes from.
    const store = storeWith(["up", head, tiles], feederInto("up", "right"));

    expect(conduitBend(store, headOf("up"))).toBe("anticlockwise");
  });

  it("turns clockwise when fed from its right", () => {
    const store = storeWith(["up", head, tiles], feederInto("up", "left"));

    expect(conduitBend(store, headOf("up"))).toBe("clockwise");
  });

  it.each(FACINGS)("prefers a straight feeder to a side one (%s)", facing => {
    const [side] = perpendicularsOf(facing);
    const store = storeWith(
      [facing, head, tiles],
      feederInto(facing, facing),
      feederInto(facing, side ?? facing)
    );

    expect(conduitBend(store, headOf(facing))).toBeNull();
  });

  it.each(FACINGS)("ignores a side belt that ends short of it (%s)", facing => {
    const [side] = perpendicularsOf(facing);
    const [feeding, anchor, length] = feederInto(facing, side ?? facing);
    const store = storeWith(
      [facing, head, tiles],
      [feeding, vector.sub(anchor, facingToVec[feeding]), length]
    );

    expect(conduitBend(store, headOf(facing))).toBeNull();
  });

  it.each(FACINGS)(
    "ignores a belt behind it facing against it (%s)",
    facing => {
      const against = FACINGS.find(
        other => vector.dot(facingToVec[other], facingToVec[facing]) < 0
      );
      const store = storeWith(
        [facing, head, tiles],
        // One tile, in the tile directly behind the head.
        [against ?? facing, vector.sub(head, facingToVec[facing]), 1]
      );

      expect(conduitBend(store, headOf(facing))).toBeNull();
    }
  );
});
