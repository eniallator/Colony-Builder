import { describe, expect, it } from "vitest";

import { idToTile, tiles, tileToId } from "./types.ts";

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
