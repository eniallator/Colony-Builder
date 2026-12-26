import {
  conduitTypes,
  defaultWorldConfig,
  unsafeBounds,
  World,
  type BuildingPorts,
  type Pos,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { defaultClientConfig } from "../config/index.ts";
import { snappedRunEnd } from "./conduit-snap.ts";

const { snapDistance } = defaultClientConfig.conveyor;
// Well inside the snap distance, in each direction.
const nudge: Pos = [0.2 * snapDistance, 0.1 * snapDistance];
const awayBy = 3 * snapDistance;

const steps = (tiles: number) =>
  tiles * defaultWorldConfig.world.subTileSideLength;

describe("snappedRunEnd by a building", () => {
  // Ports are met the same way by every conduit.
  const [conduit] = conduitTypes;
  const position: Pos = [10, 10];
  const bounds = unsafeBounds([2, 2]);
  // An input at the left of its top left tile, and an output at the right of
  // the tile beside it.
  const ports: BuildingPorts = {
    inputs: [{ tile: [0, 0], side: "left" }],
    output: { tile: [1, 0], side: "right" },
  };
  // The tiles outside them, where conduits meet them.
  const outsideInput: Pos = [8.5, 9.5];
  const outsideOutput: Pos = [11.5, 9.5];

  const worldWith = (withPorts: BuildingPorts | undefined = ports) => {
    const world = new World();
    world.entities.spawn({
      type: "carpenter",
      position,
      bounds,
      ports: withPorts,
      process: { type: "idle" },
    });
    return world;
  };

  it("starts a run on the tile where the building puts items out", () => {
    const point = vector.add(outsideOutput, nudge);

    expect(snappedRunEnd(worldWith(), conduit, point, "start")).toEqual(
      outsideOutput
    );
  });

  it("ends a run on the tile which feeds the building's input", () => {
    const point = vector.add(outsideInput, nudge);

    expect(snappedRunEnd(worldWith(), conduit, point, "end")).toEqual(
      outsideInput
    );
  });

  it("starts a run where it is when it is not near an output", () => {
    const point = vector.add(outsideInput, nudge);

    expect(snappedRunEnd(worldWith(), conduit, point, "start")).toBe(point);
  });

  it("ends a run where it is when it is not near an input", () => {
    const point = vector.add(outsideOutput, nudge);

    expect(snappedRunEnd(worldWith(), conduit, point, "end")).toBe(point);
  });

  it("starts a run where it is when it is too far from the output", () => {
    const point = vector.add(outsideOutput, [awayBy, 0]);

    expect(snappedRunEnd(worldWith(), conduit, point, "start")).toBe(point);
  });

  it("snaps to a port wherever on the building it is", () => {
    const world = worldWith({
      inputs: [{ tile: [1, 1], side: "down" }],
      output: undefined,
    });
    // Below the tile of the building at its bottom right.
    const outside: Pos = [10.5, 11.5];
    const point = vector.add(outside, nudge);

    expect(snappedRunEnd(world, conduit, point, "end")).toEqual(outside);
  });

  it("ignores a building with no ports", () => {
    const world = new World();
    world.entities.spawn({
      type: "carpenter",
      position,
      bounds,
      process: { type: "idle" },
    });
    const point = vector.add(outsideOutput, nudge);

    expect(snappedRunEnd(world, conduit, point, "start")).toBe(point);
  });

  it("ignores what has no ports, whether an entity or a structure", () => {
    const world = new World();
    world.entities.spawn({ type: "robot", position: outsideOutput, bounds });
    world.structures.addStructureAt(outsideOutput, { type: "tree" });
    const point = vector.add(outsideOutput, nudge);

    expect(snappedRunEnd(world, conduit, point, "start")).toBe(point);
  });
});

describe.each(conduitTypes)("snappedRunEnd by a %s", type => {
  // A conduit of three tiles running right, from the tile centred at `head`.
  const head: Pos = [10.5, 5.5];
  const tiles = 3;
  const worldWithConduit = () => {
    const world = new World();
    world.structures.addStructureAt(vector.add(head, [(tiles - 1) / 2, 0]), {
      type,
      data: { facing: "right", length: steps(tiles) },
    });
    return world;
  };
  // The free tiles which join the conduit at its tail, and at its head.
  const afterTail: Pos = vector.add(head, [tiles, 0]);
  const beforeHead: Pos = vector.sub(head, [1, 0]);

  it("starts a run on the tile which carries on from the end of one", () => {
    const point = vector.add(afterTail, nudge);

    expect(snappedRunEnd(worldWithConduit(), type, point, "start")).toEqual(
      afterTail
    );
  });

  it("ends a run on the tile which runs on to the start of one", () => {
    const point = vector.add(beforeHead, nudge);

    expect(snappedRunEnd(worldWithConduit(), type, point, "end")).toEqual(
      beforeHead
    );
  });

  it("doesn't join a start to a start, or an end to an end", () => {
    const world = worldWithConduit();
    const atStart = vector.add(beforeHead, nudge);
    const atEnd = vector.add(afterTail, nudge);

    expect(snappedRunEnd(world, type, atStart, "start")).toBe(atStart);
    expect(snappedRunEnd(world, type, atEnd, "end")).toBe(atEnd);
  });

  it("doesn't join one of another type", () => {
    const other =
      conduitTypes.find(conduit => conduit !== type) ??
      raise(new Error("Only one type of conduit exists"));
    const point = vector.add(afterTail, nudge);

    expect(snappedRunEnd(worldWithConduit(), other, point, "start")).toBe(
      point
    );
  });

  it("doesn't snap onto a tile which is taken", () => {
    const world = worldWithConduit();
    // Another carrying on, which takes the tile after the first's end.
    world.structures.addStructureAt(afterTail, {
      type,
      data: { facing: "right", length: steps(1) },
    });
    const point = vector.add(afterTail, nudge);

    expect(snappedRunEnd(world, type, point, "start")).not.toEqual(afterTail);
  });

  it("doesn't join one which runs another way", () => {
    const world = new World();
    // Runs down from `head`, so its tail is below it, and it begins there.
    world.structures.addStructureAt(head, {
      type,
      data: { facing: "down", length: steps(1) },
    });
    const sideOfIt = vector.add(vector.add(head, [1, 0]), nudge);

    expect(snappedRunEnd(world, type, sideOfIt, "start")).toBe(sideOfIt);
    expect(snappedRunEnd(world, type, sideOfIt, "end")).toBe(sideOfIt);
  });
});
