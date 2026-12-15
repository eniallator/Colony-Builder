import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../config/index.ts";
import { unsafeBounds } from "../geometry/bounds/index.ts";
import { FACINGS } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import { World } from "../world/index.ts";
import { portsAt, portsOf, portsOfEntity } from "./ports.ts";
import { IDLE_PROCESS } from "./types.ts";

describe("portsOfEntity and portsAt", () => {
  const building = (facing: (typeof FACINGS)[number]) => {
    const world = new World();
    const id = world.entities.spawn({
      type: "carpenter",
      position: centre,
      bounds: defaultDataConfig.entities.bounds.carpenter,
      facing,
      process: IDLE_PROCESS,
    });
    return { world, id };
  };

  it("gives a building the ports its position, bounds and facing say", () => {
    const { world, id } = building("down");

    expect(portsOfEntity(world, id)).toEqual(
      portsOf(centre, defaultDataConfig.entities.bounds.carpenter, "down")
    );
  });

  it("gives a site the ports of what it will be", () => {
    const world = new World();
    const site = world.entities.spawn({
      type: "site",
      position: centre,
      bounds: defaultDataConfig.entities.bounds.carpenter,
      process: IDLE_PROCESS,
      result: { type: "carpenter", facing: "up" },
    });

    expect(portsOfEntity(world, site)).toEqual(
      portsOf(centre, defaultDataConfig.entities.bounds.carpenter, "up")
    );
  });

  it("gives nothing to what has no process", () => {
    const { world, id } = building("right");
    world.entities.delete(id, "process");

    expect(portsOfEntity(world, id)).toBeUndefined();
  });

  it("gives nothing to what faces no way", () => {
    const { world, id } = building("right");
    world.entities.delete(id, "facing");

    expect(portsOfEntity(world, id)).toBeUndefined();
  });

  it.each(FACINGS)(
    "finds each port by a point on its tile, facing %s",
    facing => {
      const { world, id } = building(facing);
      world.indexEntities();
      const ports = portsOf(
        centre,
        defaultDataConfig.entities.bounds.carpenter,
        facing
      );

      expect(portsAt(world, vector.add(ports.input, 0.2))).toEqual([
        { id, port: "input" },
      ]);
      expect(portsAt(world, vector.sub(ports.output, 0.2))).toEqual([
        { id, port: "output" },
      ]);
    }
  );

  it("finds nothing away from the ports", () => {
    const { world } = building("right");
    // Neither a belt nor an entity with no ports has any, beside the point.
    const beside = vector.add(centre, 1.5);
    world.structures.addStructureAt(beside, {
      type: "conveyor",
      data: {
        facing: "right",
        length: defaultDataConfig.world.subTileSideLength,
      },
    });
    world.entities.spawn({
      type: "item",
      position: beside,
      bounds: defaultDataConfig.entities.bounds.item,
    });
    world.indexEntities();

    expect(portsAt(world, vector.add(centre, [0.5, 0.5]))).toEqual([]);
    expect(portsAt(world, vector.add(centre, 20))).toEqual([]);
  });
});

const bounds = unsafeBounds([2, 2]);
const centre: Pos = [10, 10];

describe("portsOf", () => {
  it("puts the ports in the top row, in on the left and out on the right, facing right", () => {
    const { input, output } = portsOf(centre, bounds, "right");

    expect(input).toEqual([9.5, 9.5]);
    expect(output).toEqual([11.5, 9.5]);
  });

  it("puts the output port's tile outside the building, in the way it faces", () => {
    for (const facing of FACINGS) {
      const { output } = portsOf(centre, bounds, facing);
      const outside = vector.sub(output, centre);
      expect(Math.max(...outside.map(Math.abs))).toBe(1.5);
    }
  });

  it("turns the ports with the building", () => {
    const { input, output } = portsOf(centre, bounds, "down");

    expect(input).toEqual([10.5, 9.5]);
    expect(output).toEqual([10.5, 11.5]);
  });

  it("keeps the ports on a different tile each", () => {
    for (const facing of FACINGS) {
      const { input, output } = portsOf(centre, bounds, facing);
      expect(vector.equals(vector.floor(input), vector.floor(output))).toBe(
        false
      );
    }
  });
});
