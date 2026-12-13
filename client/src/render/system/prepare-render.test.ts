import { createPlayer, unsafeEntityId, World } from "@colony-builder/shared";
import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { prepareRender } from "./prepare-render.ts";
import { createFakeContext, createSystemArgs } from "#test/render";

describe("prepareRender", () => {
  const start = Vector.create(9, 9);

  it("centres the camera on the player", () => {
    const world = new World();
    const position = Vector.create(3, 4);
    const playerId = createPlayer(world, position);
    const args = createSystemArgs({
      world,
      playerId,
      camera: { center: start.copy(), zoom: 0 },
    });

    prepareRender(args);

    expect(args.camera.center.toArray()).toEqual(position.toArray());
  });

  it("leaves the camera where it is without a player", () => {
    const args = createSystemArgs({
      camera: { center: start.copy(), zoom: 0 },
    });

    prepareRender(args);

    expect(args.camera.center.toArray()).toEqual(start.toArray());
  });

  it("leaves the camera where it is when the player has no position", () => {
    const args = createSystemArgs({
      playerId: unsafeEntityId(0),
      camera: { center: start.copy(), zoom: 0 },
    });

    prepareRender(args);

    expect(args.camera.center.toArray()).toEqual(start.toArray());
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
