import { describe, expect, it, vi } from "vitest";

import { defaultWorldConfig } from "./defaults.ts";
import type { WorldConfig } from "./types.ts";

// A fresh module has had no config set.
const freshHolder = async () => {
  vi.resetModules();
  return import("./holder.ts");
};

describe("hasWorldConfig", () => {
  it("is false until a config has been set", async () => {
    const { hasWorldConfig, setWorldConfig } = await freshHolder();

    expect(hasWorldConfig()).toBe(false);

    setWorldConfig(defaultWorldConfig);

    expect(hasWorldConfig()).toBe(true);
  });
});

describe("getWorldConfig", () => {
  it("fails until a config has been set", async () => {
    const { getWorldConfig } = await freshHolder();

    expect(() => getWorldConfig()).toThrow("has not been set");
  });

  it("gives the config which was set", async () => {
    const { getWorldConfig, setWorldConfig } = await freshHolder();
    const config: WorldConfig = {
      ...defaultWorldConfig,
      player: {
        ...defaultWorldConfig.player,
        speed: defaultWorldConfig.player.speed + 1,
      },
    };

    setWorldConfig(config);

    expect(getWorldConfig()).toBe(config);
  });

  it("gives the last config set", async () => {
    const { getWorldConfig, setWorldConfig } = await freshHolder();
    const last: WorldConfig = {
      ...defaultWorldConfig,
      robot: { speed: defaultWorldConfig.robot.speed + 1 },
    };

    setWorldConfig(defaultWorldConfig);
    setWorldConfig(last);

    expect(getWorldConfig()).toBe(last);
  });
});
