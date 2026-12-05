import { describe, expect, it, vi } from "vitest";

import { defaultDataConfig } from "./defaults.ts";
import type { DataConfig } from "./types.ts";

// A fresh module has had no config set, which the shared test setup always does.
const freshHolder = async () => {
  vi.resetModules();
  return import("./holder.ts");
};

describe("hasDataConfig", () => {
  it("is false until a config has been set", async () => {
    const { hasDataConfig, setDataConfig } = await freshHolder();

    expect(hasDataConfig()).toBe(false);

    setDataConfig(defaultDataConfig);

    expect(hasDataConfig()).toBe(true);
  });
});

describe("getDataConfig", () => {
  it("fails until a config has been set", async () => {
    const { getDataConfig } = await freshHolder();

    expect(() => getDataConfig()).toThrow("has not been set");
  });

  it("gives the config which was set", async () => {
    const { getDataConfig, setDataConfig } = await freshHolder();
    const config: DataConfig = {
      ...defaultDataConfig,
      player: { speed: defaultDataConfig.player.speed + 1 },
    };

    setDataConfig(config);

    expect(getDataConfig()).toBe(config);
  });

  it("gives the last config set", async () => {
    const { getDataConfig, setDataConfig } = await freshHolder();
    const last: DataConfig = {
      ...defaultDataConfig,
      robot: { speed: defaultDataConfig.robot.speed + 1 },
    };

    setDataConfig(defaultDataConfig);
    setDataConfig(last);

    expect(getDataConfig()).toBe(last);
  });
});
