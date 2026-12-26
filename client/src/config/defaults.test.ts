import { describe, expect, it } from "vitest";

import { defaultClientConfig } from "./defaults.ts";

describe("defaultClientConfig localisation", () => {
  it.each(Object.entries(defaultClientConfig.localisation))(
    "gives each of the %s a name",
    (_kind, names) => {
      for (const name of Object.values(names)) expect(name).not.toBe("");
    }
  );

  it("gives each item a different name", () => {
    const names = Object.values(defaultClientConfig.localisation.items);

    expect(new Set(names).size).toBe(names.length);
  });
});
