import { describe, expect, it, vi } from "vitest";

import { defaultClientConfig } from "./defaults.ts";
import type { ClientConfig } from "./types.ts";

// A fresh module has had no config set.
const freshHolder = async () => {
  vi.resetModules();
  return import("./holder.ts");
};

describe("getClientConfig", () => {
  it("fails until a config has been set", async () => {
    const { getClientConfig } = await freshHolder();

    expect(() => getClientConfig()).toThrow("has not been set");
  });

  it("gives the last config set", async () => {
    const { getClientConfig, setClientConfig } = await freshHolder();
    const last: ClientConfig = {
      ...defaultClientConfig,
      textures: { baseUrl: "elsewhere/" },
    };

    setClientConfig(defaultClientConfig);
    setClientConfig(last);

    expect(getClientConfig()).toBe(last);
  });
});
