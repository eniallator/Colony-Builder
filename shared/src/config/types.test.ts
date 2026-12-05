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
});
