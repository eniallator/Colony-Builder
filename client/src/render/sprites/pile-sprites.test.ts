import type { EntityType } from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import { stanceOf } from "./pile-sprites.ts";

describe("stanceOf", () => {
  const height = 2;

  it.each<[EntityType, boolean]>([
    ["pile", true],
    ["site", false],
  ])("stands a %s on its bottom edge, textured: %s", (type, textured) => {
    expect(stanceOf(type, [3, 4], height, textured)).toEqual({
      foot: [3, 5],
      tiles: 1,
    });
  });

  it("draws a pile smaller when it isn't textured", () => {
    const { foot, tiles } = stanceOf("pile", [3, 4], height, false);

    expect(tiles).toBeLessThan(1);
    expect(foot).toEqual([3, 4 + (height * tiles) / 2]);
  });
});
