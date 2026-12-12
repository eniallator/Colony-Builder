import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "./defaults.ts";

describe("defaultDataConfig localisation", () => {
  it.each(Object.entries(defaultDataConfig.localisation))(
    "gives each of the %s a name",
    (_kind, names) => {
      for (const name of Object.values(names)) expect(name).not.toBe("");
    }
  );

  it("gives each item a different name", () => {
    const names = Object.values(defaultDataConfig.localisation.items);

    expect(new Set(names).size).toBe(names.length);
  });
});
