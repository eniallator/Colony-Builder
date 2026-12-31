import {
  getWorldConfig,
  regionPosToId,
  setWorldConfig,
  tiles,
  tilesCovered,
  tileToId,
  unsafeRegionPos,
  unsafeTilePos,
  World,
  type Tile,
} from "@colony-builder/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { encodePng } from "./png.ts";
import { drawThumbnail } from "./thumbnail.ts";

vi.mock("./png.ts", () => ({ encodePng: vi.fn() }));
// What a structure covers is for each test to say.
vi.mock(import("@colony-builder/shared"), async importOriginal => ({
  ...(await importOriginal()),
  tilesCovered: vi.fn(),
}));

const image = Uint8Array.of(1);
const SIDE = 2;
// Two regions side by side, the first of them left of the origin.
const left = regionPosToId(unsafeRegionPos([-1, 0]));
const right = regionPosToId(unsafeRegionPos([0, 0]));

const [first, second] = tiles;
const colourOf: Partial<Record<string, string>> = {
  [first]: "#000001",
  [second]: "#000002",
  tree: "#000003",
  cactus_up: "#000004",
};
const colours = (name: string) => colourOf[name];

const worldOf = (leftTile: Tile = first, rightTile: Tile = second) => {
  const world = new World();
  for (const [id, tile] of [
    [left, leftTile],
    [right, rightTile],
  ] as const) {
    world.terrain.add(
      id,
      new Uint8Array(SIDE * SIDE).fill(tileToId(tile)) as never // as-never-needed: a region of tile ids
    );
  }
  return world;
};

const encoded = () => {
  const [size, palette, pixels] = vi.mocked(encodePng).mock.calls[0] ?? [];
  return { size, palette, pixels: [...(pixels ?? [])] };
};

beforeEach(() => {
  const config = getWorldConfig();
  setWorldConfig({
    ...config,
    world: { ...config.world, regionSideLength: SIDE },
  });
  vi.mocked(encodePng).mockReset().mockReturnValue(image);
  vi.mocked(tilesCovered).mockReset().mockReturnValue([]);
});

describe("drawThumbnail", () => {
  it("draws nothing unless the world has every region", () => {
    const missing = regionPosToId(unsafeRegionPos([5, 5]));

    expect(drawThumbnail(worldOf(), [left, missing], colours)).toBeUndefined();
    expect(encodePng).not.toHaveBeenCalled();
  });

  it("gives a pixel to each tile, in its tile's colour", () => {
    expect(drawThumbnail(worldOf(), [right, left], colours)).toBe(image);

    const { size, palette, pixels } = encoded();
    expect(size).toEqual([2 * SIDE, SIDE]);
    expect(pixels.map(index => palette?.[index])).toEqual(
      [first, first, second, second, first, first, second, second].map(colours)
    );
  });

  it("shows a tile without a colour as black", () => {
    drawThumbnail(worldOf(), [left], () => undefined);

    const { palette } = encoded();
    expect(new Set(palette)).toEqual(new Set(["#000000"]));
  });

  it("paints structures over the ground, as far as the picture goes", () => {
    const world = worldOf();
    world.structures.addStructureAt([0, 0], { type: "tree" });
    world.structures.addStructureAt([1, 0], { type: "tree" });
    world.structures.addStructureAt([0, 1], { type: "cactus" });
    // No colour to be had for this one.
    world.structures.addStructureAt([1, 1], { type: "fern" });
    vi.mocked(tilesCovered).mockImplementation(([x, y]) => [
      unsafeTilePos([x, y]),
      unsafeTilePos([99, 99]),
    ]);

    drawThumbnail(world, [left, right], colours);

    const { palette, pixels } = encoded();
    const drawn = pixels.map(index => palette?.[index]);
    const [ground, other] = [colours(first), colours(second)];
    expect(drawn).toEqual([
      ground,
      ground,
      colours("tree"),
      colours("tree"),
      ground,
      ground,
      colours("cactus_up"),
      other,
    ]);
    // Each kind is added to the palette once.
    expect(palette).toHaveLength(tiles.length + 2);
  });

  it("passes over a structure which has gone", () => {
    const world = worldOf();
    world.structures.addStructureAt([0, 0], { type: "tree" });
    vi.spyOn(world.structures, "optGetStructure").mockReturnValue(undefined);

    drawThumbnail(world, [right], colours);

    expect(tilesCovered).not.toHaveBeenCalled();
  });
});
