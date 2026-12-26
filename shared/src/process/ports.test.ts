import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../config/index.ts";
import { unsafeBounds } from "../geometry/bounds/index.ts";
import { FACINGS, facingToVec } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import { World } from "../world/index.ts";
import {
  isSameSpot,
  outsideOf,
  portAtSpot,
  portNear,
  portsAt,
  portsOfEntity,
  portSpotNear,
  portSpotsOf,
  type Port,
} from "./ports.ts";
import type { BuildingPorts, PortSpot } from "./types.ts";

const bounds = unsafeBounds([2, 2]);
const centre: Pos = [10, 10];

// A building with `ports`, whose top left tile is the one with its corner at 9, 9.
const building = (ports?: BuildingPorts) => {
  const world = new World();
  const id = world.entities.spawn({
    position: centre,
    bounds,
    ...(ports != null && { ports }),
  });
  return { world, id };
};

// An input on the top left tile and an output on the top right, as one might be laid out.
const inputSpot: PortSpot = { tile: [0, 0], side: "left" };
const layout: BuildingPorts = {
  inputs: [inputSpot],
  output: { tile: [1, 0], side: "right" },
};
const input: Port = { kind: "input", side: "left", inside: [9.5, 9.5] };
const output: Port = { kind: "output", side: "right", inside: [10.5, 9.5] };

describe("portsOfEntity", () => {
  it("gives nothing to a building with no ports", () => {
    const { world, id } = building();

    expect(portsOfEntity(world, id)).toEqual([]);
  });

  it("puts each port on the tile of the building it names, counted from its top left", () => {
    const { world, id } = building(layout);

    expect(portsOfEntity(world, id)).toEqual(
      expect.arrayContaining([input, output])
    );
    expect(portsOfEntity(world, id)).toHaveLength(2);
  });

  it("gives every port in, and the one out", () => {
    const { world, id } = building({
      inputs: [
        { tile: [0, 0], side: "up" },
        { tile: [0, 1], side: "left" },
      ],
      output: { tile: [1, 1], side: "down" },
    });

    const kinds = portsOfEntity(world, id).map(({ kind }) => kind);

    expect(kinds.toSorted()).toEqual(["input", "input", "output"]);
  });

  it("gives a building with ports in but none out only those", () => {
    const { world, id } = building({ inputs: [inputSpot] });

    expect(portsOfEntity(world, id)).toEqual([input]);
  });

  it("keeps the side each port is at", () => {
    const { world, id } = building({
      inputs: FACINGS.map(side => ({ tile: [0, 0], side })),
    });

    expect(portsOfEntity(world, id).map(({ side }) => side)).toEqual(FACINGS);
  });

  it("follows the building when it moves", () => {
    const { world, id } = building(layout);
    world.entities.add(id, "position", vector.add(centre, [4, 2]));

    expect(portsOfEntity(world, id)).toEqual(
      expect.arrayContaining([
        { ...input, inside: vector.add(input.inside, [4, 2]) },
      ])
    );
  });
});

describe("portSpotNear", () => {
  it.each([
    ["right", [10.9, 9.2], [1, 0]],
    ["left", [9.1, 10.8], [0, 1]],
    ["up", [9.3, 9.1], [0, 0]],
    ["down", [10.6, 10.9], [1, 1]],
  ] satisfies [PortSpot["side"], Pos, PortSpot["tile"]][])(
    "puts a point nearest its %s edge on that edge, at the tile it is level with",
    (side, point, tile) => {
      expect(portSpotNear(centre, bounds, point)).toEqual({ tile, side });
    }
  );

  it("measures each edge from the centre as a share of the way out to it", () => {
    // Nearer the long side by tiles, but nearer the end by the share of the way.
    expect(portSpotNear(centre, unsafeBounds([4, 2]), [11, 10.8])).toEqual({
      tile: [3, 1],
      side: "down",
    });
  });

  it("keeps a point outside the building to the tiles of its edge", () => {
    expect(portSpotNear(centre, bounds, [30, 10])).toEqual({
      tile: [1, 1],
      side: "right",
    });
  });

  it("gives nothing at the centre, where no edge is nearer", () => {
    expect(portSpotNear(centre, bounds, centre)).toBeUndefined();
  });
});

describe("portAtSpot", () => {
  it("puts a port on the tile named, counted from the building's top left", () => {
    expect(portAtSpot(centre, bounds, inputSpot, "input")).toEqual(input);
    expect(
      portAtSpot(centre, bounds, { tile: [1, 0], side: "right" }, "output")
    ).toEqual(output);
  });
});

describe("outsideOf", () => {
  it.each(FACINGS)("is a tile on from the port's, to its %s", side => {
    const inside: Pos = [3.5, 4.5];

    expect(outsideOf({ kind: "input", side, inside })).toEqual(
      vector.add(inside, facingToVec[side])
    );
  });
});

describe("portsAt", () => {
  const withPorts = () => {
    const { world, id } = building(layout);
    world.indexEntities();
    return { world, id };
  };

  it("finds an input by a point on its inside tile", () => {
    const { world, id } = withPorts();

    expect(portsAt(world, vector.add(input.inside, 0.2))).toEqual([
      { id, port: input },
    ]);
  });

  it("finds an output by a point on its outside tile", () => {
    const { world, id } = withPorts();

    expect(portsAt(world, vector.add(outsideOf(output), 0.2))).toEqual([
      { id, port: output },
    ]);
  });

  it("finds nothing at the tile an input's belt ends on, nor the one an output is on", () => {
    const { world } = withPorts();

    expect(portsAt(world, outsideOf(input))).toEqual([]);
    expect(portsAt(world, output.inside)).toEqual([]);
  });

  it("finds nothing away from the ports", () => {
    const { world } = withPorts();
    // Neither a belt nor an entity with no ports has any, beside the point.
    const beside = vector.add(centre, 1.5);
    world.structures.addStructureAt(beside, {
      type: "conveyor",
      data: {
        facing: "right",
        length: defaultWorldConfig.world.subTileSideLength,
      },
    });
    world.entities.spawn({
      type: "item",
      position: beside,
      bounds: defaultWorldConfig.entities.bounds.item,
    });
    world.indexEntities();

    expect(portsAt(world, vector.add(centre, [0.5, 0.5]))).toEqual([]);
    expect(portsAt(world, vector.add(centre, 20))).toEqual([]);
  });
});

describe("isSameSpot", () => {
  const spot: PortSpot = { tile: [1, 0], side: "up" };

  it("is true of the same edge of the same tile", () => {
    expect(isSameSpot(spot, { ...spot })).toBe(true);
  });

  it.each<PortSpot>([
    { tile: [0, 0], side: "up" },
    { tile: [1, 0], side: "right" },
  ])("is false of %o", other => {
    expect(isSameSpot(spot, other)).toBe(false);
  });
});

describe("portSpotsOf", () => {
  it("gives every spot with the kind it holds", () => {
    const spots = portSpotsOf(layout);

    expect(spots).toEqual(
      expect.arrayContaining([
        { kind: "input", spot: inputSpot },
        { kind: "output", spot: layout.output },
      ])
    );
    expect(spots).toHaveLength(2);
  });

  it("gives no output where there is none", () => {
    expect(portSpotsOf({ inputs: [] })).toEqual([]);
  });
});

describe("portNear", () => {
  // Two ports on the one tile, on edges which meet.
  const left: PortSpot = { tile: [0, 0], side: "left" };
  const up: PortSpot = { tile: [0, 0], side: "up" };

  const indexed = (ports?: BuildingPorts) => {
    const made = building(ports);
    made.world.indexEntities();
    return made;
  };

  it.each<[Pos, "input" | "output", PortSpot]>([
    [[9.1, 9.5], "input", left],
    [[9.5, 9.1], "output", up],
    // Far from either edge, the nearer one still.
    [[9.9, 9.8], "output", up],
    [[9.8, 9.9], "input", left],
  ])("gives the port nearest %o on its tile", (point, kind, spot) => {
    const { world, id } = indexed({ inputs: [left], output: up });

    expect(portNear(world, point)).toEqual({ id, kind, spot });
  });

  it("gives nothing on a tile with no port", () => {
    const { world } = indexed(layout);

    expect(portNear(world, [9.5, 10.5])).toBeUndefined();
  });

  it("gives nothing on a building with no ports", () => {
    const { world } = indexed();

    expect(portNear(world, [9.5, 9.5])).toBeUndefined();
  });

  it("passes over what stands there which is no entity", () => {
    const world = new World();
    world.structures.addStructureAt(centre, { type: "tree" });

    expect(portNear(world, centre)).toBeUndefined();
  });
});
