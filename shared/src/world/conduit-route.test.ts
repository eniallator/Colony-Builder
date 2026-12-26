import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultWorldConfig } from "../config/index.ts";
import { TILE_BOUNDS } from "../geometry/bounds/index.ts";
import { FACINGS, facingToVec, type Facing } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import { portsOfEntity, type Port } from "../process/ports.ts";
import type { PortKind } from "../process/types.ts";
import {
  chooseRoute,
  endsOn,
  nextFacing,
  routesFrom,
  runRoutes,
} from "./conduit-route.ts";
import type { RunFacings } from "./structure/helpers.ts";
import { conduitTypes, type ConduitType } from "./structure/types.ts";
import { World } from "./world.ts";

vi.mock(import("../process/ports.ts"), async importOriginal => ({
  ...(await importOriginal()),
  portsOfEntity: vi.fn(),
}));

// For what is the same of every conduit.
const [conduit] = conduitTypes;
const start: Pos = [8.5, 8.5];
const end: Pos = [12.5, 6.5];
const beside = (point: Pos, facing: Facing, tiles = 1): Pos =>
  vector.add(point, vector.multiply(facingToVec[facing], tiles));

// A one tile conduit at `point`.
const addConduit = (
  world: World,
  point: Pos,
  facing: Facing,
  type: ConduitType = conduit
) => {
  world.structures.addStructureAt(point, {
    type,
    data: { facing, length: defaultWorldConfig.world.subTileSideLength },
  });
};

// A building with a single port, which conduits meet at `point`.
const addPort = (world: World, point: Pos, kind: PortKind, side: Facing) => {
  const inside = vector.sub(point, facingToVec[side]);
  const port: Port = { kind, side, inside };
  world.entities.spawn({ position: inside, bounds: TILE_BOUNDS });
  world.indexEntities();
  vi.mocked(portsOfEntity).mockReturnValue([port]);
};

const fromsOf = (routes: RunFacings[]) => [
  ...new Set(routes.map(({ from }) => from)),
];
const tosOf = (routes: RunFacings[]) => [
  ...new Set(routes.map(({ to }) => to)),
];

beforeEach(() => {
  vi.mocked(portsOfEntity).mockReset().mockReturnValue([]);
});

describe("endsOn", () => {
  it.each(FACINGS)("is true of one which ends on the tile (%s)", facing => {
    const world = new World();
    addConduit(world, start, facing);

    expect(endsOn(world.structures, start, facing, conduit)).toBe(true);
  });

  it("is false of one facing another way, or none", () => {
    const world = new World();
    addConduit(world, start, "right");

    expect(endsOn(world.structures, start, "up", conduit)).toBe(false);
    expect(endsOn(world.structures, end, "right", conduit)).toBe(false);
  });

  it("is false of a conduit of another type", () => {
    const other =
      conduitTypes.find(type => type !== conduit) ??
      raise(new Error("Only one type of conduit exists"));
    const world = new World();
    addConduit(world, start, "right");

    expect(endsOn(world.structures, start, "right", other)).toBe(false);
  });
});

describe("runRoutes", () => {
  it("goes across, then up or down, between ends which join nothing", () => {
    expect(runRoutes(new World(), conduit, start, end)[0]).toEqual({
      from: "right",
      to: "up",
    });
  });

  it("goes straight along a line", () => {
    expect(runRoutes(new World(), conduit, start, [8.5, 12.5])[0]).toEqual({
      from: "down",
      to: "down",
    });
  });

  it("faces one way for a single tile", () => {
    expect(runRoutes(new World(), conduit, start, start)).toEqual(
      FACINGS.map(facing => ({ from: facing, to: facing }))
    );
  });

  it.each(conduitTypes)(
    "carries on from a %s feeding it, and never back into it",
    type => {
      const world = new World();
      addConduit(world, beside(start, "up"), "down", type);

      const routes = runRoutes(world, type, start, [12.5, 12.5]);

      expect(routes[0]?.from).toBe("down");
      expect(fromsOf(routes)).not.toContain("up");
    }
  );

  it("carries on from a port feeding it", () => {
    const world = new World();
    addPort(world, start, "output", "down");

    const routes = runRoutes(world, conduit, start, [12.5, 12.5]);

    expect(routes[0]?.from).toBe("down");
    expect(fromsOf(routes)).not.toContain("up");
  });

  it.each(conduitTypes)("only ends into a %s it runs on to", type => {
    const world = new World();
    addConduit(world, beside(end, "right"), "right", type);

    expect(tosOf(runRoutes(world, type, start, end))).toEqual(["right"]);
  });

  it("only ends into a port it runs on to", () => {
    const world = new World();
    addPort(world, end, "input", "left");

    expect(tosOf(runRoutes(world, conduit, start, end))).toEqual(["right"]);
  });

  it("ends any way beside a conduit it doesn't run on to", () => {
    const world = new World();
    addConduit(world, beside(end, "right"), "up");

    expect(tosOf(runRoutes(world, conduit, start, end)).length).toBeGreaterThan(
      1
    );
  });

  it("leaves out ports of the other kind, or met elsewhere", () => {
    const wrongKind = new World();
    addPort(wrongKind, end, "output", "left");
    const routes = runRoutes(wrongKind, conduit, start, end);
    const elsewhere = new World();
    addPort(elsewhere, beside(end, "up"), "input", "left");

    expect(routes).toEqual(runRoutes(elsewhere, conduit, start, end));
    expect(tosOf(routes).length).toBeGreaterThan(1);
  });

  it("joins no conduit of another type", () => {
    const other =
      conduitTypes.find(type => type !== conduit) ??
      raise(new Error("Only one type of conduit exists"));
    const world = new World();
    addConduit(world, beside(start, "up"), "down", other);
    addConduit(world, beside(end, "right"), "right", other);

    expect(runRoutes(world, conduit, start, end)).toEqual(
      runRoutes(new World(), conduit, start, end)
    );
  });

  it("has none where an end faces the wrong way", () => {
    const world = new World();
    addConduit(world, beside(start, "left"), "right");
    addConduit(world, beside(end, "down"), "down");

    expect(runRoutes(world, conduit, start, end)).not.toContainEqual({
      from: "right",
      to: "down",
    });
  });
});

const routes: RunFacings[] = [
  { from: "right", to: "up" },
  { from: "right", to: "right" },
  { from: "up", to: "right" },
];

describe("routesFrom", () => {
  it("keeps those which start the way given", () => {
    expect(routesFrom(routes, "up")).toEqual([routes[2]]);
  });

  it("keeps them all where none does", () => {
    expect(routesFrom(routes, "left")).toEqual(routes);
    expect(routesFrom(routes, undefined)).toEqual(routes);
  });
});

describe("chooseRoute", () => {
  it("is the first with nothing chosen", () => {
    expect(chooseRoute(routes, {})).toEqual(routes[0]);
  });

  it("keeps the end chosen, among those of the start chosen", () => {
    expect(chooseRoute(routes, { to: "right" })).toEqual(routes[1]);
    expect(chooseRoute(routes, { from: "up", to: "up" })).toEqual(routes[2]);
  });

  it("is nothing without a route", () => {
    expect(chooseRoute([], { from: "up" })).toBeUndefined();
  });
});

describe("nextFacing", () => {
  it("is the next one clockwise of those allowed", () => {
    expect(nextFacing(["right", "left"], "right")).toBe("left");
    expect(nextFacing(["right", "left"], "left")).toBe("right");
  });

  it("stays where no other is allowed", () => {
    expect(nextFacing(["up"], "up")).toBe("up");
    expect(nextFacing([], "up")).toBe("up");
  });
});
