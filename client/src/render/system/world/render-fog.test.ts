import {
  defaultDataConfig,
  regionPosToId,
  tiles,
  tileToId,
  unsafeRegionPos,
  World,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { toElement } from "niall-utils/ui";
import { Vector } from "vectyped/classes";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ClientSystemContext } from "../../../system.ts";
import { getAtlas, type Atlas } from "../../atlas.ts";
import {
  renderFogBackdrop,
  renderFogEdge,
  renderFogIntro,
} from "./render-fog.ts";
import {
  atlasOf,
  createFakeContext,
  createSystemArgs,
  FakePath,
  FakePattern,
  spriteOf,
  TILE_SIZE,
} from "#test/render";

vi.mock("../../atlas.ts", () => ({ getAtlas: vi.fn() }));

const { regionSideLength: side } = defaultDataConfig.world;
const { fadeStepSeconds, cloudTiles } = defaultDataConfig.fog;
const [tile] = tiles;
const [fogColour, thickColour, thinColour] = ["#101010", "#202020", "#303030"];

const atlas = atlasOf({
  fog: spriteOf({ colour: fogColour }),
  fog_veil_1: spriteOf({ colour: thickColour }),
  fog_veil_2: spriteOf({ colour: thinColour }),
});

const frameOf = (now = 1) => ({ now, start: 0, lastFrame: now, delta: 0 });

/** A world with a region of ground at each of the given region positions. */
const worldOf = (...regions: [x: number, y: number][]) => {
  const world = new World();
  for (const [x, y] of regions) {
    world.terrain.add(
      regionPosToId(unsafeRegionPos([x, y])),
      Array.from({ length: side ** 2 }, () => tileToId(tile))
    );
  }
  return world;
};

/** A canvas with room for `size` pixels each way. */
const canvasOf = (size: number) => {
  const { canvas } = createSystemArgs();
  canvas.width = size;
  canvas.height = size;
  return canvas;
};

const rectsOf = (shape: unknown) =>
  shape instanceof FakePath ? shape.rects : raise(new Error("Not a path"));

beforeEach(() => {
  vi.stubGlobal("Path2D", FakePath);
  vi.mocked(getAtlas).mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const render = (
  system: typeof renderFogEdge,
  shown: Atlas | null,
  overrides: Partial<ClientSystemContext>
) => {
  vi.mocked(getAtlas).mockReturnValue(shown ?? undefined);
  const fake = createFakeContext();
  const alphas: number[] = [];
  fake.context.fill.mockImplementation((path: unknown) => {
    fake.painted.push({ style: fake.context.fillStyle, shape: path });
    alphas.push(fake.context.globalAlpha);
  });
  system(createSystemArgs({ ctx: fake.ctx, ...overrides }));
  return { ...fake, alphas };
};

describe("renderFogBackdrop", () => {
  let backdrop: HTMLElement;

  beforeEach(() => {
    backdrop = toElement('<div id="fog"></div>');
    document.body.append(backdrop);
  });

  afterEach(() => {
    backdrop.remove();
  });

  const place = (shown: Atlas | null, zoom: number, centre: Vector<2>) =>
    render(renderFogBackdrop, shown, {
      canvas: canvasOf(100),
      camera: { center: centre, zoom },
    });

  it("leaves the fog be until the atlas has loaded", () => {
    place(null, 1, Vector.zero(2));

    expect(backdrop.style).toHaveLength(0);
  });

  it("leaves the fog be without a fog sprite", () => {
    place(atlasOf({}), 1, Vector.zero(2));

    expect(backdrop.style).toHaveLength(0);
  });

  it("sizes a tile of fog to a tile of ground", () => {
    place(atlas, 3, Vector.zero(2));

    expect(backdrop.style.getPropertyValue("--fog-px")).toBe("8px");
  });

  it("slides the fog by how far into a tile the world's origin is", () => {
    // At 8px a tile, the canvas's middle (50) is 6 tiles and 2px along.
    place(atlas, 3, Vector.create(0, 0));

    expect(backdrop.style.getPropertyValue("--fog-x")).toBe("2px");
    expect(backdrop.style.getPropertyValue("--fog-y")).toBe("2px");
  });

  it("slides by a whole tile or more the same as a part", () => {
    // A camera a tile and a half along puts the origin 12px back.
    place(atlas, 3, Vector.create(1.5, 1.5));

    expect(backdrop.style.getPropertyValue("--fog-x")).toBe("6px");
  });

  it("shows the texture where it can be told apart", () => {
    place(atlas, 3, Vector.zero(2));

    expect(backdrop.style.getPropertyValue("--fog-image")).toBe(
      "var(--fog-tile)"
    );
    expect(backdrop.style.getPropertyValue("--fog-colour")).toBe(fogColour);
  });

  it("shows the map of cloud, over the flat colour, when zoomed out", () => {
    place(atlas, 1, Vector.zero(2));

    expect(backdrop.style.getPropertyValue("--fog-image")).toBe(
      "var(--fog-clouds)"
    );
    expect(backdrop.style.getPropertyValue("--fog-colour")).toBe(fogColour);
  });

  it("sizes the map of cloud to a pixel a tile when zoomed out", () => {
    place(atlas, 1, Vector.zero(2));

    expect(backdrop.style.getPropertyValue("--fog-px")).toBe(
      `${2 * cloudTiles}px`
    );
  });

  it("slides the map of cloud by how far into it the world's origin is", () => {
    // At 2px a tile, the canvas's middle (50) is 25 tiles along, well inside a
    // map of cloud.
    place(atlas, 1, Vector.zero(2));

    expect(backdrop.style.getPropertyValue("--fog-x")).toBe("50px");
    expect(backdrop.style.getPropertyValue("--fog-y")).toBe("50px");
  });
});

describe("renderFogEdge", () => {
  // At 1px per tile a block of regions fits, as flat colours.
  const zoom = 0;
  const size = 200;

  /** Each region's tiles which were veiled, with the colour veiling them. */
  const veiledIn = (
    painted: { style: unknown; shape: unknown }[],
    colour: string
  ) =>
    painted
      .filter(({ style }) => style === colour)
      .flatMap(({ shape }) => rectsOf(shape));

  const edgeOf = (
    world: World,
    shown: Atlas | null = atlas,
    overrides: Partial<ClientSystemContext> = {}
  ) =>
    render(renderFogEdge, shown, {
      canvas: canvasOf(size),
      world,
      camera: { center: Vector.zero(2), zoom },
      ...overrides,
    });

  it("draws nothing until the atlas has loaded", () => {
    const { painted, context } = edgeOf(worldOf([0, 0]), null);

    expect(painted).toEqual([]);
    expect(context.save).not.toHaveBeenCalled();
  });

  it("draws nothing when the atlas has no veils", () => {
    const { painted } = edgeOf(worldOf([0, 0]), atlasOf({ fog: spriteOf() }));

    expect(painted).toEqual([]);
  });

  it("draws nothing when no region has unloaded ground near it", () => {
    const { painted, context } = edgeOf(worldOf(), atlas);

    expect(painted).toEqual([]);
    expect(context.save).not.toHaveBeenCalled();
  });

  describe("a lone region", () => {
    it("veils its edge tiles thickly and the ring inside thinly", () => {
      const { painted } = edgeOf(worldOf([0, 0]));

      expect(painted.map(({ style }) => style)).toEqual([
        thinColour,
        thickColour,
      ]);
      expect(veiledIn(painted, thickColour)).toHaveLength(4 * side - 4);
      expect(veiledIn(painted, thinColour)).toHaveLength(4 * (side - 2) - 4);
    });

    it("keeps each veiled tile as a unit square at its own position", () => {
      const { painted } = edgeOf(worldOf([0, 0]));

      const rects = veiledIn(painted, thickColour);
      expect(rects).toContainEqual([0, 0, 1, 1]);
      expect(rects).toContainEqual([side - 1, side - 1, 1, 1]);
      expect(rects).not.toContainEqual([side / 2, side / 2, 1, 1]);
    });

    it("scales the tiles up from the world's origin, then puts that back", () => {
      const { context } = edgeOf(worldOf([0, 0]), atlas, {
        camera: { center: Vector.zero(2), zoom: 1 },
      });

      // The canvas's middle is the origin, with the camera on it.
      expect(context.translate).toHaveBeenCalledExactlyOnceWith(
        size / 2,
        size / 2
      );
      expect(context.scale).toHaveBeenCalledExactlyOnceWith(2, 2);
      expect(context.restore).toHaveBeenCalledOnce();
    });

    it("fades a flat colour to the share the veil covers", () => {
      const { alphas, context } = edgeOf(worldOf([0, 0]));

      // The thinnest veil covers 1 part in 3, the thickest 2.
      expect(alphas).toEqual([1 / 3, 2 / 3]);
      expect(context.globalAlpha).toBe(1);
    });

    it("lays textured veils, scaled from the art to a tile, at full alpha", () => {
      const { painted, alphas, context } = edgeOf(worldOf([0, 0]), atlas, {
        camera: { center: Vector.create(1, 1), zoom: 3 },
      });

      const pattern = painted[0]?.style;
      expect(pattern).toBeInstanceOf(FakePattern);
      expect((pattern as FakePattern).setTransform).toHaveBeenCalledWith({
        a: 1 / TILE_SIZE,
        d: 1 / TILE_SIZE,
        e: 0,
        f: 0,
      });
      expect(alphas).toEqual([1, 1]);
      expect(context.imageSmoothingEnabled).toBe(true);
    });
  });

  // A block of regions, three on a side, with the middle one's position (0, 0).
  const block = [-1, 0, 1].flatMap(y =>
    [-1, 0, 1].map((x): [number, number] => [x, y])
  );

  it("veils nothing inside a region ringed by others", () => {
    const { painted } = edgeOf(worldOf(...block));

    const inMiddle = painted
      .flatMap(({ shape }) => rectsOf(shape))
      .filter(([x, y]) => x >= 0 && x < side && y >= 0 && y < side);
    expect(inMiddle).toEqual([]);
    // The block's own outer edge is veiled, though.
    expect(veiledIn(painted, thickColour)).toHaveLength(12 * side - 4);
  });

  it("veils the ground round a gap between regions", () => {
    const { painted } = edgeOf(
      worldOf(...block.filter(([x, y]) => x !== 0 || y !== 0))
    );

    // The block's outer edge, and the ring of tiles round the gap.
    expect(veiledIn(painted, thickColour)).toHaveLength(
      12 * side - 4 + 4 * (side + 2) - 4
    );
  });

  describe("as regions load and unload", () => {
    it("veils a region's edge where ground has unloaded beside it", () => {
      const world = worldOf([0, 0], [1, 0]);
      edgeOf(world);
      world.terrain.delete(regionPosToId(unsafeRegionPos([1, 0])));

      const { painted } = edgeOf(world);

      expect(veiledIn(painted, thickColour)).toHaveLength(4 * side - 4);
    });

    it("lifts a region's veil where ground has loaded beside it", () => {
      const world = worldOf([0, 0]);
      edgeOf(world);
      world.terrain.add(
        regionPosToId(unsafeRegionPos([1, 0])),
        Array.from({ length: side ** 2 }, () => tileToId(tile))
      );

      const { painted } = edgeOf(world);

      // Two regions side by side have a block's outer edge, 2 by 1.
      expect(veiledIn(painted, thickColour)).toHaveLength(6 * side - 4);
    });

    it("leaves the veils alone while nothing has loaded or unloaded", () => {
      const world = worldOf([0, 0]);
      const first = edgeOf(world);

      const second = edgeOf(world);

      expect(second.painted.map(({ shape }) => shape)).toEqual(
        first.painted.map(({ shape }) => shape)
      );
    });

    it("keeps a region's veils, made once, for every frame after", () => {
      const world = worldOf([0, 0]);
      const made: unknown[] = [];
      vi.stubGlobal(
        "Path2D",
        class extends FakePath {
          constructor() {
            super();
            made.push(this);
          }
        }
      );
      edgeOf(world);
      const afterFirst = made.length;

      edgeOf(world);

      expect(made).toHaveLength(afterFirst);
    });
  });

  it("draws only the regions on the screen", () => {
    const { painted } = edgeOf(worldOf([0, 0], [100, 100]));

    // Only the first region's tiles.
    expect(veiledIn(painted, thickColour)).toHaveLength(4 * side - 4);
  });

  it("draws nothing when none of the veiled regions are on the screen", () => {
    const { painted, context } = edgeOf(worldOf([100, 100]));

    expect(painted).toEqual([]);
    expect(context.save).not.toHaveBeenCalled();
  });
});

describe("renderFogIntro", () => {
  const canvas = canvasOf(640);
  // The interface's pixel size, as the page has not set one.
  const unit = 2;
  const cell = TILE_SIZE * unit;

  const intro = (world: World, now: number, shown: Atlas | null = atlas) =>
    render(renderFogIntro, shown, { canvas, world, time: frameOf(now) });

  /** How far, in cells, a cell's rect is from the middle of the canvas. */
  const distanceOf = ([x, y]: number[]) =>
    Math.hypot(
      ((x ?? 0) + cell / 2 - canvas.width / 2) / cell,
      ((y ?? 0) + cell / 2 - canvas.height / 2) / cell
    );

  /** Time enough for the fog to clear. */
  const CLEARED = fadeStepSeconds * 100;

  it("draws nothing until the atlas has loaded", () => {
    const { painted } = intro(new World(), 1, null);

    expect(painted).toEqual([]);
  });

  it("starts as all fog, fixed to the screen at the interface's pixel size", () => {
    const { painted } = intro(new World(), 1);

    expect(painted).toHaveLength(1);
    const pattern = painted[0]?.style;
    expect(pattern).toBeInstanceOf(FakePattern);
    expect((pattern as FakePattern).setTransform).toHaveBeenCalledWith({
      a: unit,
      d: unit,
      e: 0,
      f: 0,
    });
    expect(rectsOf(painted[0]?.shape)).toHaveLength(
      Math.ceil(canvas.width / cell) * Math.ceil(canvas.height / cell)
    );
  });

  it("clears from the middle outwards", () => {
    const world = new World();
    intro(world, 1);

    const { painted } = intro(world, 1 + fadeStepSeconds);

    // A veil over the cells nearest the middle, then fog over the rest.
    expect(painted).toHaveLength(2);
    const [cleared, waiting] = painted.map(({ shape }) =>
      rectsOf(shape).map(distanceOf)
    );
    expect(Math.max(...(cleared ?? []))).toBeLessThan(
      Math.min(...(waiting ?? []))
    );
  });

  it("ends with the view clear, and draws nothing from then on", () => {
    const world = new World();
    intro(world, 1);

    const last = intro(world, 1 + CLEARED);
    const after = intro(world, 2 + CLEARED);

    expect(last.painted).toEqual([]);
    expect(after.painted).toEqual([]);
    expect(after.context.createPattern).not.toHaveBeenCalled();
  });

  it("has nothing to play without veils", () => {
    const world = new World();

    const { painted } = intro(world, 1, atlasOf({ fog: spriteOf() }));
    const next = intro(world, 1);

    expect(painted).toEqual([]);
    expect(next.painted).toEqual([]);
  });

  it("has nothing to play without the fog", () => {
    const { painted } = intro(
      new World(),
      1,
      atlasOf({ fog_veil_1: spriteOf() })
    );

    expect(painted).toEqual([]);
  });

  it("throws for a fog sprite with no frames", () => {
    expect(() =>
      intro(
        new World(),
        1,
        atlasOf({
          fog: spriteOf({ frames: [] }),
          fog_veil_1: spriteOf(),
        })
      )
    ).toThrow("Fog has no frames");
  });
});
