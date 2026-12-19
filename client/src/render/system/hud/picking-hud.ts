import {
  canAfford,
  conveyorHead,
  conveyorLegsBetween,
  placedAt,
  placementAt,
  portAtSpot,
  termsOf,
  type PlacedKind,
  type Pos,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { getElement } from "niall-utils/ui";
import { vector } from "vectyped/functional";

import {
  describePicking,
  pickedTask,
  placingSpot,
  type Picking,
} from "../../../input/picking.ts";
import type { ClientSystemContext } from "../../../system.ts";
import { openDialog } from "../../../ui/dialog/dialog.ts";
import { setText } from "../../../ui/widgets/rows.ts";
import { getAtlas } from "../../atlas.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";
import { PILE_SPRITE, stanceOf } from "../../sprites/pile-sprites.ts";
import { portSpriteOf } from "../../sprites/port-sprites.ts";
import { usesTextures } from "../../sprites/sprite.ts";
import {
  paintConveyor,
  paintSprite,
  paintWithShadow,
  type Painter,
} from "../painter.ts";
import { bendOf } from "../world/conveyor-bend.ts";

// Seconds for the preview to fade out and back in.
export const FADE_SEC = 1.2;

// How see-through the preview is where the item can't go.
export const REFUSED_ALPHA = 0.2;

// The sprites which preview something of this kind: its shadow, then itself.
export const previewSpritesOf = (
  kind: Exclude<PlacedKind, { domain: "port" }>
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
  const kind = picked.type === "place" ? picked.kind : undefined;
  const held = world.entities.optGet(entityId, "inventory")?.items ?? {};
  // The player has to hold what placing one takes; a robot may yet gather it.
  const outOfStock =
    entityId === playerId &&
    kind != null &&
    !canAfford(held, termsOf(kind)?.needs ?? []);
  // Giving up, or the one the task is for has gone.
  if (
    keyboard.wasPressed("Escape") ||
    world.entities.optGet(entityId, "taskList") == null ||
    outOfStock
  ) {
    stop();
    return;
  }

  const alert = getElement("#alert");
  alert.hidden = false;
  setText(getElement(".message", alert), describePicking(picked));

  const { worldPos, clicked } = pointerDetails.value;
  const spot =
    picked.type === "place" && worldPos != null
      ? placingSpot(picked, worldPos, world)
      : undefined;
  const placement =
    kind != null && spot != null
      ? placementAt(world, kind, spot.target, spot.end)
      : null;
  // Anything placed has to be allowed there, and held by the player in full.
  const allowed =
    kind == null ||
    (placement != null &&
      (entityId !== playerId || canAfford(held, placement.needs)));
  const task = allowed ? pickedTask(picked, pointerDetails.value, world) : null;

  // The first click of a run only sets where it starts.
  if (
    clicked &&
    allowed &&
    picked.type === "place" &&
    picked.kind.domain === "structure" &&
    picked.start == null &&
    spot != null
  ) {
    picking.setValue({ ...picked, start: spot.target });
    return;
  }

  if (clicked && task != null) {
    send({
      type: "taskAction",
      id: entityId,
      action: { type: "add", tasks: [task] },
    });
    stop();
    // Back to the robot's list, to see the task on it.
    if (entityId !== playerId) openDialog(dialog, { type: "robot", entityId });
    return;
  }

  const atlas = getAtlas();
  if (
    picked.type !== "place" ||
    kind == null ||
    worldPos == null ||
    spot == null ||
    atlas == null
  ) {
    return;
  }

  const pxPerTile = pxPerTileOf(camera);
  const footOf = (pos: Pos) =>
    pipe(
      pos,
      vector.multiply(pxPerTile),
      vector.add(screenOrigin(canvas, camera))
    );
  const painter: Painter = {
    ctx,
    atlas,
    textured: usesTextures(pxPerTile),
    now: time.now,
  };
  const wave = Math.sin((2 * Math.PI * time.now) / FADE_SEC);

  // Where it can't go, or can't be paid for, it is shown refused.
  ctx.globalAlpha = allowed ? 0.55 + 0.25 * wave : REFUSED_ALPHA;
  if (kind.domain === "structure") {
    // The run laid so far, bending where it turns.
    const origin = screenOrigin(canvas, camera);
    const legs = conveyorLegsBetween(spot.target, spot.end ?? spot.target);
    for (const [idx, leg] of legs.entries()) {
      const feeder = legs[idx - 1]?.facing;
      for (const belt of leg.belts) {
        const turns =
          feeder != null &&
          vector.equals(conveyorHead(belt.worldPos, belt.data), leg.head);
        paintConveyor(
          painter,
          belt,
          turns ? bendOf(leg.facing, feeder) : null,
          origin,
          pxPerTile
        );
      }
    }
  } else if (kind.domain === "port") {
    // On the building's edge, or by the pointer where none will take it.
    const port =
      placement != null && "spot" in placement
        ? portAtSpot(
            world.entities.get(placement.building, "position"),
            world.entities.get(placement.building, "bounds"),
            placement.spot,
            kind.type
          )
        : {
            kind: kind.type,
            side: "right" as const,
            inside: pipe(worldPos, vector.floor, vector.add(0.5)),
          };
    paintSprite(
      painter,
      portSpriteOf(port),
      footOf(vector.add(port.inside, [0, 0.5])),
      pxPerTile
    );
  } else if (kind.type !== "robot") {
    // A pile or building covers whole tiles under the pointer, casting no
    // shadow.
    const { type } = kind;
    const { position, bounds } = placedAt(kind, worldPos);
    const { foot, tiles } = stanceOf(
      type,
      position,
      bounds[1],
      painter.textured
    );
    paintSprite(
      painter,
      type === "pile" ? PILE_SPRITE : type,
      footOf(foot),
      tiles * pxPerTile
    );
  } else {
    paintWithShadow(
      painter,
      ...previewSpritesOf(kind),
      footOf(worldPos),
      pxPerTile
    );
  }
  ctx.globalAlpha = 1;
};
