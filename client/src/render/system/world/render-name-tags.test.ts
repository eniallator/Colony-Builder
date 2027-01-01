import { World } from "@little-foundry/shared";
import { entityComponents } from "@little-foundry/shared/testing";
import { beforeEach, describe, expect, it } from "vitest";

import { getClientConfig } from "../../../config/index.ts";
import type { ClientSystemContext } from "../../../system.ts";
import { screenOrigin } from "../../camera.ts";
import { renderNameTags } from "./render-name-tags.ts";
import { createFakeContext, createSystemArgs } from "#test/render";

const ZOOM = 4;
const PX_PER_TILE = 2 ** ZOOM;

const render = (names: string[], zoom = ZOOM) => {
  const world = new World();
  for (const name of names) {
    world.entities.spawn(entityComponents({ name, position: [1, 2] }));
  }
  const fake = createFakeContext();
  const written: { style: unknown; text: unknown }[] = [];
  fake.context.fillText.mockImplementation(text => {
    written.push({ style: fake.context.fillStyle, text });
  });
  const args = createSystemArgs({
    world,
    ctx: fake.ctx,
    camera: { center: [0, 0], zoom },
  });
  document.body.replaceChildren(args.canvas);
  args.canvas.style.setProperty("--px-text", "#abcdef");
  args.canvas.style.setProperty("--px-outline", "#123456");
  args.canvas.style.setProperty("--px-font", "monospace");

  renderNameTags(args);

  return { ...fake, args, written };
};

// Where a name is written, on the canvas of `args`.
const writtenAt = ({ canvas, camera }: ClientSystemContext) => {
  const { padding, gap } = getClientConfig().nameTag;
  const [left, top] = screenOrigin(canvas, camera);
  // The player is a tile right and two down, and stands a tile tall.
  return [left + PX_PER_TILE, top + PX_PER_TILE - gap - padding] as const;
};

beforeEach(() => {
  document.body.replaceChildren();
});

describe("renderNameTags", () => {
  it("writes a name over its shadow, in the interface's colours", () => {
    const { written, context } = render(["Ada"]);

    expect(written).toEqual([
      { style: "#123456", text: "Ada" },
      { style: "#abcdef", text: "Ada" },
    ]);
    expect(context.font).toBe(
      `${getClientConfig().nameTag.fontSize}px monospace`
    );
  });

  it("centres the name, floating above the player's tile", () => {
    const { context, args } = render(["Ada"]);

    expect(context.fillText).toHaveBeenLastCalledWith(
      "Ada",
      ...writtenAt(args)
    );
  });

  it("offsets the shadow from the name", () => {
    const { context, args } = render(["Ada"]);

    const { shadowOffset } = getClientConfig().nameTag;
    const [x, y] = writtenAt(args);
    expect(context.fillText).toHaveBeenNthCalledWith(
      1,
      "Ada",
      x + shadowOffset,
      y + shadowOffset
    );
  });

  it("puts a padded background behind the name", () => {
    const { painted, args, context } = render(["Ada"]);

    const { fontSize, padding, background } = getClientConfig().nameTag;
    const [x, y] = writtenAt(args);
    const { width } = context.measureText("Ada");
    expect(painted).toEqual([
      {
        style: background,
        shape: [
          x - width / 2 - padding,
          y - fontSize - padding,
          width + 2 * padding,
          fontSize + 2 * padding,
        ],
      },
    ]);
  });

  it("names every player", () => {
    const { written } = render(["Ada", "Bea"]);

    expect(new Set(written.map(({ text }) => text))).toEqual(
      new Set(["Ada", "Bea"])
    );
  });

  it("still writes names zoomed out to flat colours", () => {
    const { context } = render(["Ada"], 1);

    expect(context.fillText).toHaveBeenCalledWith(
      "Ada",
      expect.any(Number),
      expect.any(Number)
    );
  });
});
