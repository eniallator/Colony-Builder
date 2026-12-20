import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultDataConfig } from "../config/index.ts";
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
} from "./conveyor-route.ts";
import type { RunFacings } from "./structure/helpers.ts";
import { World } from "./world.ts";

vi.mock(import("../process/ports.ts"), async importOriginal => ({
  ...(await importOriginal()),
  portsOfEntity: vi.fn(),
}));

const start: Pos = [8.5, 8.5];
const end: Pos = [12.5, 6.5];
const beside = (point: Pos, facing: Facing, tiles = 1): Pos =>
  vector.add(point, vector.multiply(facingToVec[facing], tiles));

// A one tile belt at `point`.
const addBelt = (world: World, point: Pos, facing: Facing) => {
  world.structures.addStructureAt(point, {
    type: "conveyor",
    data: { facing, length: defaultDataConfig.world.subTileSideLength },
  });
};

// A building with a single port, which belts meet at `point`.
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
  it.each(FACINGS)("is true of a belt which ends on the tile (%s)", facing => {
    const world = new World();
    addBelt(world, start, facing);

    expect(endsOn(world.structures, start, facing)).toBe(true);
  });

  it("is false of a belt facing another way, or none", () => {
    const world = new World();
    addBelt(world, start, "right");

    expect(endsOn(world.structures, start, "up")).toBe(false);
    expect(endsOn(world.structures, end, "right")).toBe(false);
  });
});

describe("runRoutes", () => {
  it("goes across, then up or down, between ends which join nothing", () => {
    expect(runRoutes(new World(), start, end)[0]).toEqual({
      from: "right",
      to: "up",
    });
  });

  it("goes straight along a line", () => {
    expect(runRoutes(new World(), start, [8.5, 12.5])[0]).toEqual({
      from: "down",
      to: "down",
    });
  });

  it("faces one way for a single tile", () => {
    expect(runRoutes(new World(), start, start)).toEqual(
      FACINGS.map(facing => ({ from: facing, to: facing }))
    );
  });

  it.each(["belt", "port"])(
    "carries on from a %s feeding it, and never back into it",
    source => {
      const world = new World();
      if (source === "belt") addBelt(world, beside(start, "up"), "down");
      else addPort(world, start, "output", "down");

      const routes = runRoutes(world, start, [12.5, 12.5]);

      expect(routes[0]?.from).toBe("down");
      expect(fromsOf(routes)).not.toContain("up");
    }
  );

  it.each(["belt", "port"])("only ends into a %s it runs on to", target => {
    const world = new World();
    if (target === "belt") addBelt(world, beside(end, "right"), "right");
    else addPort(world, end, "input", "left");

    expect(tosOf(runRoutes(world, start, end))).toEqual(["right"]);
  });

  it("ends any way beside a belt it doesn't run on to", () => {
    const world = new World();
    addBelt(world, beside(end, "right"), "up");

    expect(tosOf(runRoutes(world, start, end)).length).toBeGreaterThan(1);
  });

  it("leaves out ports of the other kind, or met elsewhere", () => {
    const wrongKind = new World();
    addPort(wrongKind, end, "output", "left");
    const routes = runRoutes(wrongKind, start, end);
    const elsewhere = new World();
    addPort(elsewhere, beside(end, "up"), "input", "left");

    expect(routes).toEqual(runRoutes(elsewhere, start, end));
    expect(tosOf(routes).length).toBeGreaterThan(1);
  });

  it("has none where an end faces the wrong way", () => {
    const world = new World();
    addBelt(world, beside(start, "left"), "right");
    addBelt(world, beside(end, "down"), "down");

    expect(runRoutes(world, start, end)).not.toContainEqual({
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
