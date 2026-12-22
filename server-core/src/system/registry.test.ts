import { selfMovementSystem } from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import { outputSystem } from "../process/system.ts";
import { taskSystem } from "../task/system.ts";
import { facingSystem } from "./facing.ts";
import { pickupSystem } from "./pickup.ts";
import { serverSystems } from "./registry.ts";
import { sproutSystem } from "./sprout.ts";

describe("serverSystems", () => {
  it("includes the movement system", () => {
    expect(serverSystems).toContain(selfMovementSystem);
  });

  it("includes the task system", () => {
    expect(serverSystems).toContain(taskSystem);
  });

  it("includes the pickup system", () => {
    expect(serverSystems).toContain(pickupSystem);
  });

  it("includes the sprout system", () => {
    expect(serverSystems).toContain(sproutSystem);
  });

  it("includes the output system", () => {
    expect(serverSystems).toContain(outputSystem);
  });

  it("turns entities after everything has moved them", () => {
    expect(serverSystems.at(-1)).toBe(facingSystem);
  });
});
