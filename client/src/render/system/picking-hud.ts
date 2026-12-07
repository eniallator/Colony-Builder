import {
  getDataConfig,
  placedAt,
  type Facing,
  type PlacedKind,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import type { Vector } from "vectyped";

import type { ClientSystemContext } from "../../system.ts";
import { openDialog } from "../../ui/dialog.ts";
import { describePicking, pickedTask, type Picking } from "../../ui/picking.ts";
import { setText } from "../../ui/rows.ts";
import { getAtlas } from "../atlas.ts";
import { PILE_SPRITE, stanceOf } from "../pile-sprites.ts";
import { usesTextures } from "../sprite.ts";
import { paintSprite, paintWithShadow, type Painter } from "./painter.ts";
import { screenOrigin } from "./screen.ts";

/** Seconds for the preview to fade out and back in. */
export const FADE_SEC = 1.2;

/** How see-through the preview is where the item can't go. */
export const REFUSED_ALPHA = 0.2;

/** The next way round, a quarter turn clockwise. */
const turnedFrom: Record<Facing, Facing> = {
  right: "down",
  down: "left",
  left: "up",
  up: "right",
};

/** The sprites which preview something of this kind: its shadow, then itself. */
export const previewSpritesOf = (
  kind: PlacedKind
): [shadow: "shadow" | "shadow_small", sprite: string] => {
  switch (kind.domain) {
    case "entity":
      return ["shadow", `${kind.type}_down`];

    case "structure":
      return ["shadow_small", kind.type];

    default:
      return checkExhausted(kind);
  }
};

export const hidePickingHud = (): void => {
  getElement("#alert").hidden = true;
};

/**
 * Shows an alert saying what's being picked, and previews an item being placed
 * under the pointer, fading in and out as it isn't there yet. A left click on
 * something which will do adds the task to the list it's for, and Escape gives
 * up.
 */
export const renderPickingHud = (
  {
    canvas,
    ctx,
    camera,
    world,
    time,
    keyboard,
    playerId,
    dialog,
    picking,
    pointerDetails,
    send,
  }: ClientSystemContext,
  picked: Picking
): void => {
  const stop = () => {
    picking.setValue(null);
    hidePickingHud();
  };

  const { entityId } = picked;
  const placeable =
    picked.type === "placeItem"
      ? getDataConfig().placing.placeables.get(picked.itemType)
      : undefined;
  // The player has to hold enough to place it; a robot may yet gather it.
  const outOfStock =
    picked.type === "placeItem" &&
    entityId === playerId &&
    (world.entities.optGet(entityId, "inventory")?.items[picked.itemType]
      ?.count ?? 0) < (placeable?.cost ?? 1);
  // Giving up, or the one the task is for has gone.
  if (
    keyboard.wasPressed("Escape") ||
    world.entities.optGet(entityId, "taskList") == null ||
    outOfStock
  ) {
    stop();
    return;
  }

  if (picked.type === "placeItem" && keyboard.wasPressed("KeyR")) {
    picking.setValue({
      ...picked,
      facing: turnedFrom[picked.facing ?? "right"],
    });
  }

  const alert = getElement("#alert");
  alert.hidden = false;
  setText(getElement(".message", alert), describePicking(picked));

  const { worldPos, clicked } = pointerDetails.value;
  const task = pickedTask(picked, pointerDetails.value, world);

  if (clicked && task != null) {
    send({ type: "addTasks", id: entityId, tasks: [task] });
    stop();
    // Back to the robot's list, to see the task on it.
    if (entityId !== playerId) {
      openDialog(dialog, { type: "robot", entityId });
    }
    return;
  }

  const atlas = getAtlas();
  if (
    picked.type !== "placeItem" ||
    placeable == null ||
    worldPos == null ||
    atlas == null
  ) {
    return;
  }

  const pxPerTile = 2 ** camera.zoom;
  const footOf = (pos: Vector<2>) =>
    pos.copy().multiply(pxPerTile).add(screenOrigin(canvas, camera));
  const painter: Painter = {
    ctx,
    atlas,
    textured: usesTextures(pxPerTile),
    now: time.now,
  };
  const wave = Math.sin((2 * Math.PI * time.now) / FADE_SEC);

  ctx.globalAlpha = task != null ? 0.55 + 0.25 * wave : REFUSED_ALPHA;
  if (placeable.domain === "entity" && placeable.type !== "robot") {
    // A pile or building covers whole tiles under the pointer, casting no
    // shadow. A building is turned as it will be, ports and all.
    const { type } = placeable;
    const facing = picked.facing ?? "right";
    const { position, bounds } = placedAt(placeable, worldPos);
    const { foot, tiles } = stanceOf(
      type,
      position,
      bounds.height,
      painter.textured
    );
    paintSprite(
      painter,
      type === "pile" ? PILE_SPRITE : `${type}_${facing}`,
      footOf(foot),
      tiles * pxPerTile
    );
  } else {
    paintWithShadow(
      painter,
      ...previewSpritesOf(placeable),
      footOf(worldPos),
      pxPerTile
    );
  }
  ctx.globalAlpha = 1;
};
