import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "./defaults.ts";
import { encDataConfig, encSemver } from "./types.ts";

describe("encDataConfig", () => {
  it("round-trips the default config", () => {
    expect(
      encDataConfig.decode(encDataConfig.encode(defaultDataConfig))
    ).toEqual(defaultDataConfig);
  });

  it("begins an encoded config with its version", () => {
    const version = encSemver.encode(defaultDataConfig.version);

    expect(
      encDataConfig.encode(defaultDataConfig).subarray(0, version.length)
    ).toEqual(version);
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
    const world = (subTileSideLength: number) => ({
      ...defaultDataConfig,
      world: { ...defaultDataConfig.world, subTileSideLength },
    });

    expect(encDataConfig.guard(world(1))).toBe(true);
    expect(encDataConfig.guard(world(0))).toBe(false);
  });
});
