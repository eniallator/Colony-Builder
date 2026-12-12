import type { ClientSystem } from "../../system.ts";

export const prepareRender: ClientSystem = ({
  ctx,
  canvas,
  playerId,
  world,
  camera,
}) => {
  const playerPos =
    playerId != null ? world.entities.optGet(playerId, "position") : undefined;
  if (playerPos != null) camera.center = playerPos.copy();

  // Left clear, so the fog behind the canvas shows where nothing is drawn.
  ctx.clearRect(0, 0, canvas.width, canvas.height);
};
