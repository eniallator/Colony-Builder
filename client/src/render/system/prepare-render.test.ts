import {
  createPlayer,
  unsafeEntityId,
  World,
  type Pos,
} from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import { prepareRender } from "./prepare-render.ts";
import { createFakeContext, createSystemArgs } from "#test/render";

describe("prepareRender", () => {
  const start: Pos = [9, 9];

  it("centres the camera on the player", () => {
    const world = new World();
    const position: Pos = [3, 4];
    const playerId = createPlayer(world, position);
    const args = createSystemArgs({
      world,
      playerId,
      camera: { center: start, zoom: 0 },
    });

    prepareRender(args);

    expect(args.camera.center).toEqual(position);
  });

  it("leaves the camera where it is without a player", () => {
    const args = createSystemArgs({
      camera: { center: start, zoom: 0 },
    });

    prepareRender(args);

    expect(args.camera.center).toEqual(start);
  });

  it("leaves the camera where it is when the player has no position", () => {
    const args = createSystemArgs({
      playerId: unsafeEntityId(0),
      camera: { center: start, zoom: 0 },
    });

    prepareRender(args);

    expect(args.camera.center).toEqual(start);
  });

  it("clears the whole canvas, leaving the fog behind it showing", () => {
    const { ctx, context } = createFakeContext();
    const args = createSystemArgs({ ctx });

    prepareRender(args);

    expect(context.clearRect).toHaveBeenCalledExactlyOnceWith(
      0,
      0,
      args.canvas.width,
      args.canvas.height
    );
  });
});
