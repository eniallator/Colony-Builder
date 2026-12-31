import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultClientConfig } from "./defaults.ts";
import { loadClientConfig } from "./saved.ts";
import type { ClientConfig } from "./types.ts";

vi.mock("./saved.ts", () => ({ loadClientConfig: vi.fn() }));

const loaded: ClientConfig = {
  ...defaultClientConfig,
  textures: { baseUrl: "loaded/" },
};

// A fresh module has had nothing set.
const freshHolder = async () => {
  vi.resetModules();
  return import("./holder.ts");
};

beforeEach(() => {
  vi.mocked(loadClientConfig).mockReset().mockReturnValue(loaded);
});

describe("getClientConfig", () => {
  it("has the config loaded from the start", async () => {
    const { getClientConfig } = await freshHolder();

    expect(loadClientConfig).toHaveBeenCalledOnce();
    expect(getClientConfig()).toEqual(loaded);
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
