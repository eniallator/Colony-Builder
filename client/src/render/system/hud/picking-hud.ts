import {
  buildingTiers,
  canAfford,
  conduitHead,
  getWorldConfig,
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
  runFacingsAt,
  turnedChoice,
  type Picking,
} from "../../../input/picking.ts";
import type { ClientSystemContext } from "../../../system.ts";
import { openDialog } from "../../../ui/dialog/dialog.ts";
import { setText } from "../../../ui/widgets/rows.ts";
import { getAtlas } from "../../atlas.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";
import { PILE_SPRITE, stanceOf } from "../../sprites/pile-sprites.ts";
import { portSpriteName, portSpriteOf } from "../../sprites/port-sprites.ts";
import { refusedAtlas } from "../../sprites/refused-atlas.ts";
import { usesTextures } from "../../sprites/sprite.ts";
import {
  conduitSpriteName,
  pumpSpriteName,
} from "../../sprites/structure-sprites.ts";
import {
  paintConduit,
  paintSprite,
  paintWithShadow,
  type Painter,
} from "../painter.ts";
import { bendOf } from "../world/conduit-bend.ts";

// Seconds for the preview to fade out and back in.
export const FADE_SEC = 1.2;

// How see-through the preview is where the item can't go.
export const REFUSED_ALPHA = 0.8;

// How much of the red shows at its lightest, as it pulses up to all of it.
export const REFUSED_LIGHTEST = 0.4;

// The sprites which preview something of this kind: its shadow, then itself.
export const previewSpritesOf = (
  kind: Exclude<PlacedKind, { domain: "port" }>
): [shadow: "shadow" | "shadow_small", sprite: string] => {
  switch (kind.domain) {
    case "entity":
      return ["shadow", `${kind.type}_down`];

    case "structure":
    case "pump":
      return ["shadow_small", kind.type];

    default:
      return checkExhausted(kind);
  }
};

/**
 * The sprite which shows something of `kind` held at `point`, not lined up with
 * anything: its name, where it stands, and how many tiles wide each tile of its
 * art is drawn.
 */
const heldSprite = (
  kind: PlacedKind,
  point: Pos,
  textured: boolean
): [name: string, foot: Pos, size: number] => {
  // What takes a tile is centred on the point.
  const under = vector.add(point, [0, 0.5]);
  if (kind.domain === "structure") {
    return [conduitSpriteName(kind.type, "right"), under, 1];
  }
  if (kind.domain === "pump") return [pumpSpriteName("right"), under, 1];
  if (kind.domain === "port") {
    return [portSpriteName(buildingTiers[0], kind.type, "right"), under, 1];
  }

  const { type } = kind;
  if (type === "robot") return [previewSpritesOf(kind)[1], point, 1];

  const [, height] = getWorldConfig().entities.bounds[type];
  const { foot, tiles } = stanceOf(type, point, height, textured);
  return [
    type === "pile" ? PILE_SPRITE : `${type}_${buildingTiers[0]}`,
    foot,
    tiles,
  ];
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

  // What is being picked, as of any turn made this frame.
  let current = picked;
  if (picked.type === "place" && spot != null && keyboard.wasPressed("KeyR")) {
    current = { ...picked, chosen: turnedChoice(picked, spot, world) };
    picking.setValue(current);
  }

  const placement =
    current.type === "place" && spot != null
      ? placementAt(
          world,
          current.kind,
          spot.target,
          spot.end,
          runFacingsAt(current, spot, world)
        )
      : null;
  // Anything placed has to be allowed there, and held by the player in full.
  const allowed =
    kind == null ||
    (placement != null &&
      (entityId !== playerId || canAfford(held, placement.needs)));
  const task = allowed
    ? pickedTask(current, pointerDetails.value, world)
    : null;

  // The first click of a run only sets where it starts.
  if (
    clicked &&
    allowed &&
    current.type === "place" &&
    current.kind.domain === "structure" &&
    current.start == null &&
    spot != null
  ) {
    picking.setValue({ ...current, start: spot.target });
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

  // Where it can't go, or can't be paid for, it is shown red, held by the
  // pointer rather than lined up with anything.
  ctx.globalAlpha = allowed ? 0.55 + 0.25 * wave : REFUSED_ALPHA;
  if (!allowed || placement == null) {
    const [name, foot, size] = heldSprite(kind, worldPos, painter.textured);
    const at = footOf(foot);
    paintSprite(painter, name, at, size * pxPerTile);
    // The red is laid over it, growing stronger and lighter again.
    ctx.globalAlpha =
      REFUSED_ALPHA *
      (REFUSED_LIGHTEST + ((1 - REFUSED_LIGHTEST) * (1 + wave)) / 2);
    paintSprite(
      { ...painter, atlas: refusedAtlas(atlas) },
      name,
      at,
      size * pxPerTile
    );
  } else {
    switch (placement.type) {
      case "run": {
        // The run laid so far, bending where it turns.
        const origin = screenOrigin(canvas, camera);
        const {
          legs,
          kind: { type },
        } = placement;
        for (const [idx, leg] of legs.entries()) {
          const feeder = legs[idx - 1]?.facing;
          for (const piece of leg.pieces) {
            const turns =
              feeder != null &&
              vector.equals(conduitHead(piece.worldPos, piece.data), leg.head);
            paintConduit(
              painter,
              { type, ...piece },
              turns ? bendOf(leg.facing, feeder) : null,
              origin,
              pxPerTile
            );
          }
        }
        break;
      }

      case "pump":
        paintSprite(
          painter,
          pumpSpriteName(placement.facing),
          footOf(vector.add(placement.position, [0, 0.5])),
          pxPerTile
        );
        break;

      case "port": {
        // On the building's edge.
        const port = portAtSpot(
          world.entities.get(placement.building, "position"),
          world.entities.get(placement.building, "bounds"),
          placement.spot,
          placement.kind.type
        );
        paintSprite(
          painter,
          portSpriteOf(buildingTiers[0], port),
          footOf(vector.add(port.inside, [0, 0.5])),
          pxPerTile
        );
        break;
      }

      case "entity": {
        if (placement.kind.type === "robot") {
          paintWithShadow(
            painter,
            ...previewSpritesOf(placement.kind),
            footOf(worldPos),
            pxPerTile
          );
          break;
        }

        // A pile or building covers whole tiles under the pointer, casting no
        // shadow.
        const { type } = placement.kind;
        const { position, bounds } = placedAt(placement.kind, worldPos);
        const { foot, tiles } = stanceOf(
          type,
          position,
          bounds[1],
          painter.textured
        );
        paintSprite(
          painter,
          type === "pile" ? PILE_SPRITE : `${type}_${buildingTiers[0]}`,
          footOf(foot),
          tiles * pxPerTile
        );
        break;
      }

      default:
        checkExhausted(placement);
    }
  }
  ctx.globalAlpha = 1;
};
