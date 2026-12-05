import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "./defaults.ts";
import { encDataConfig } from "./types.ts";

describe("encDataConfig", () => {
  it("round-trips the default config", () => {
    expect(
      encDataConfig.decode(encDataConfig.encode(defaultDataConfig))
    ).toEqual(defaultDataConfig);
  });

  it("rejects a config missing a domain", () => {
    const { player: _player, ...rest } = defaultDataConfig;

    expect(encDataConfig.guard(rest)).toBe(false);
  });

  it("needs a region at least two tiles wide", () => {
    const world = (regionSideLength: number) => ({
      ...defaultDataConfig,
      world: { ...defaultDataConfig.world, regionSideLength },
    });

    expect(encDataConfig.guard(world(2))).toBe(true);
    expect(encDataConfig.guard(world(1))).toBe(false);
  });

  it("needs a tile at least one step wide", () => {
    const world = (subRegionSideLength: number) => ({
      ...defaultDataConfig,
      world: { ...defaultDataConfig.world, subRegionSideLength },
    });

    expect(encDataConfig.guard(world(1))).toBe(true);
    expect(encDataConfig.guard(world(0))).toBe(false);
  });
});
