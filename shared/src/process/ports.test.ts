import { Vector } from "vectyped";
import { describe, expect, it } from "vitest";

import { FACINGS } from "../facing.ts";
import { portsOf } from "./ports.ts";

const bounds = { width: 2, height: 2 };
const centre = Vector.create(10, 10);

describe("portsOf", () => {
  it("puts the ports in the top row, in on the left and out on the right, facing right", () => {
    const { input, output } = portsOf(centre, bounds, "right");

    expect(input.toArray()).toEqual([9.5, 9.5]);
    expect(output.toArray()).toEqual([11.5, 9.5]);
  });

  it("puts the output port's tile outside the building, in the way it faces", () => {
    for (const facing of FACINGS) {
      const { output } = portsOf(centre, bounds, facing);
      const outside = output.copy().sub(centre);
      expect(Math.max(...outside.toArray().map(Math.abs))).toBe(1.5);
    }
  });

  it("turns the ports with the building", () => {
    const { input, output } = portsOf(centre, bounds, "down");

    expect(input.toArray()).toEqual([10.5, 9.5]);
    expect(output.toArray()).toEqual([10.5, 11.5]);
  });

  it("keeps the ports on a different tile each", () => {
    for (const facing of FACINGS) {
      const { input, output } = portsOf(centre, bounds, facing);
      expect(input.copy().floor().equals(output.copy().floor())).toBe(false);
    }
  });
});
