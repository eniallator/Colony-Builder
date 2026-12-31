import { describe, expect, it } from "vitest";

import { createStateful } from "./types.ts";

describe("createStateful", () => {
  it("holds what it was last set to", () => {
    const stateful = createStateful(1);
    expect(stateful.value).toBe(1);

    stateful.setValue(2);

    expect(stateful.value).toBe(2);
  });
});
