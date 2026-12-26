import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "./defaults.ts";
import { encSemver, encWorldConfig } from "./types.ts";

describe("encWorldConfig", () => {
  it("round-trips the default config", () => {
    expect(
      encWorldConfig.decode(encWorldConfig.encode(defaultWorldConfig))
    ).toEqual(defaultWorldConfig);
  });

  it("begins an encoded config with its version", () => {
    const version = encSemver.encode(defaultWorldConfig.version);

    expect(
      encWorldConfig.encode(defaultWorldConfig).subarray(0, version.length)
    ).toEqual(version);
  });

  it("rejects a config missing a domain", () => {
    const { player: _player, ...rest } = defaultWorldConfig;

    expect(encWorldConfig.guard(rest)).toBe(false);
  });

  it("needs a region at least two tiles wide", () => {
    const world = (regionSideLength: number) => ({
      ...defaultWorldConfig,
      world: { ...defaultWorldConfig.world, regionSideLength },
    });

    expect(encWorldConfig.guard(world(2))).toBe(true);
    expect(encWorldConfig.guard(world(1))).toBe(false);
  });

  it("needs a tile at least one step wide", () => {
    const world = (subTileSideLength: number) => ({
      ...defaultWorldConfig,
      world: { ...defaultWorldConfig.world, subTileSideLength },
    });

    expect(encWorldConfig.guard(world(1))).toBe(true);
    expect(encWorldConfig.guard(world(0))).toBe(false);
  });
});
