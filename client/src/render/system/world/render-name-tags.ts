import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getClientConfig } from "../../../config/index.ts";
import type { ClientSystem } from "../../../system.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";

/**
 * Writes each player's name above their head, in the interface's font and
 * colours, at every zoom.
 */
export const renderNameTags: ClientSystem = ({
  canvas,
  ctx,
  camera,
  world,
}) => {
  const { fontSize, shadowOffset, padding, gap, background } =
    getClientConfig().nameTag;
  const pxPerTile = pxPerTileOf(camera);
  const origin = screenOrigin(canvas, camera);
  const style = getComputedStyle(canvas);
  const property = (name: string) => style.getPropertyValue(name);

  ctx.save();
  ctx.font = `${fontSize}px ${property("--px-font")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";

  for (const id of world.entities.query("name", "position")) {
    const name = world.entities.get(id, "name");
    // A player stands a tile tall from their feet.
    const [x, y] = pipe(
      world.entities.get(id, "position"),
      vector.multiply(pxPerTile),
      vector.add(origin),
      vector.sub([0, pxPerTile + padding + gap]),
      vector.round()
    );
    const width = Math.ceil(ctx.measureText(name).width);
    ctx.fillStyle = background;
    ctx.fillRect(
      Math.round(x - width / 2) - padding,
      y - fontSize - padding,
      width + 2 * padding,
      fontSize + 2 * padding
    );
    ctx.fillStyle = property("--px-outline");
    ctx.fillText(name, x + shadowOffset, y + shadowOffset);
    ctx.fillStyle = property("--px-text");
    ctx.fillText(name, x, y);
  }

  ctx.restore();
};
