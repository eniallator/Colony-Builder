import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../../config/index.ts";
import {
  encRegionTiles,
  encTileId,
  idToTile,
  tiles,
  tileToId,
  type RegionTiles,
  type TileId,
} from "./types.ts";

describe("tiles", () => {
  it("lists every tile", () => {
    expect(tiles.toSorted()).toEqual([
      "basalt",
      "copper_deposit",
      "grass",
      "ice",
      "iron_deposit",
      "lava",
      "marsh",
      "moss",
      "oil",
      "red_clay",
      "sand",
      "snow",
      "stone",
      "sulfur_pool",
      "water",
    ]);
  });
});

describe("tileToId / idToTile", () => {
  it("gives every tile its own id", () => {
    expect(new Set(tiles.map(tileToId)).size).toBe(tiles.length);
  });

  it.each(tiles)("round-trips %s", tile => {
    expect(idToTile(tileToId(tile))).toBe(tile);
  });
});

describe("encTileId", () => {
  it.each(tiles)("round-trips %s", tile => {
    const id = tileToId(tile);

    expect(encTileId.decode(encTileId.encode(id))).toBe(id);
  });

  it.each(tiles)("encodes %s as a single byte holding its id", tile => {
    const id = tileToId(tile);

    expect(encTileId.encode(id)).toEqual(Uint8Array.of(id));
  });

  it("accepts only whole numbers that are a tile's index", () => {
    expect(encTileId.guard(0)).toBe(true);
    expect(encTileId.guard(tiles.length - 1)).toBe(true);
    expect(encTileId.guard(tiles.length)).toBe(false);
    expect(encTileId.guard(-1)).toBe(false);
    expect(encTileId.guard(1.5)).toBe(false);
    expect(encTileId.guard("grass")).toBe(false);
  });

  it("returns undefined for a byte that is not a tile's index", () => {
    expect(encTileId.decode(Uint8Array.of(tiles.length))).toBeUndefined();
  });
});

describe("encRegionTiles", () => {
  const count = defaultWorldConfig.world.regionSideLength ** 2;
  const region = (tileAt: (i: number) => TileId): RegionTiles =>
    Array.from({ length: count }, (_, i) => tileAt(i));

  const firstTile = tileToId(tiles[0]);
  const secondTile = tileToId(tiles[1]);
  const uniform = region(() => firstTile);
  const checkerboard = region(i => (i % 2 ? secondTile : firstTile));

  it("round-trips a region", () => {
    expect(encRegionTiles.decode(encRegionTiles.encode(uniform))).toEqual(
      uniform
    );
    expect(encRegionTiles.decode(encRegionTiles.encode(checkerboard))).toEqual(
      checkerboard
    );
  });

  it("stores one byte per tile", () => {
    expect(encRegionTiles.encode(uniform)).toHaveLength(count);
    expect(encRegionTiles.encode(checkerboard)).toHaveLength(count);
  });

  it("rejects a region with the wrong number of tiles", () => {
    expect(encRegionTiles.guard(uniform.slice(1))).toBe(false);
    expect(encRegionTiles.guard([...uniform, firstTile])).toBe(false);
  });

  it("rejects an unknown tile", () => {
    expect(encRegionTiles.guard(uniform.map(() => "not a tile"))).toBe(false);
  });
});
