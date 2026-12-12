import {
  getDataConfig,
  isDismantlable,
  isWorkable,
  type ClientMessage,
  type Task,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { memoize } from "niall-utils/data";
import { clamp } from "niall-utils/math";
import { addListener, toElement } from "niall-utils/ui";
import { Vector } from "vectyped";

import type { ClientSystem, ClientSystemContext } from "../../system.ts";
import { toCanvasCoords, type Camera } from "../../ui/camera.ts";
import {
  clickableSelect,
  type AnyClickableSelect,
  type ClickableCallback,
  type ClickableTarget,
  type PointerDetails,
  type SelectOption,
} from "../../ui/clickable.ts";
import { openDialog, type Dialog } from "../../ui/dialog.ts";
import { gatherableAt } from "../../ui/picking.ts";
import type { Stateful } from "../../ui/types.ts";
import { paintUiTextures } from "../../ui/ui-textures.ts";
import { getAtlas } from "../atlas.ts";
import { usesTextures } from "../sprite.ts";
import { spriteRect } from "./painter.ts";
import { hidePickingHud, renderPickingHud } from "./picking-hud.ts";

interface Shown {
  /** The click this popover belongs to. */
  details: PointerDetails;
  popover: HTMLElement;
}

/** The popover on screen, if any. At most one exists at a time. */
let shown: Shown | null = null;

const dismiss = () => {
  shown?.popover.remove();
  shown = null;
};

/**
 * Dismisses the popover on a pointer press anywhere outside it, or on Escape.
 * The popover is manual (not light-dismissing) so that the press which opened
 * it is not also what closes it. Set up once; the listeners act on whatever
 * popover is shown.
 */
const listenForDismissal = memoize(() => {
  addListener(document.body, "pointerdown", ({ target }) => {
    if (!(target instanceof Node && shown?.popover.contains(target))) dismiss();
  });
  addListener(document.body, "keydown", ({ code }) => {
    if (code === "Escape") dismiss();
  });
});

/** Where `target` stands in the world, if it is still there. */
export const footPosOf = (
  world: World,
  target: ClickableTarget
): Vector<2> | undefined => {
  switch (target.domain) {
    case "entity":
      return world.entities.optGet(target.id, "position");

    case "structure": {
      const worldPos = world.structures.optGetStructure(
        target.regionId,
        target.subRegionId
      )?.worldPos;
      return worldPos != null ? Vector.create(...worldPos) : undefined;
    }

    default:
      return checkExhausted(target);
  }
};

const showPopover = (
  details: PointerDetails,
  select: AnyClickableSelect
): Shown => {
  listenForDismissal();

  const popover = toElement(`
    <div class="click-popover" popover="manual">
      <div class="click-popover-title">${select.title}</div>
    </div>
  `);

  for (const { label, value } of select.options) {
    const button = toElement(`<button type="button">${label}</button>`);
    addListener(button, "click", () => {
      select.onSelect(value);
      dismiss();
    });
    popover.append(button);
  }

  document.body.append(popover);
  popover.showPopover();
  return { details, popover };
};

/**
 * Whether any part of `target` is on the canvas. A structure counts by its whole
 * sprite, so a tall one stays while its top is in view after its base has
 * scrolled off. Anything else, or any target before the atlas has loaded, counts
 * by its foot.
 */
const isOnScreen = (
  canvas: HTMLCanvasElement,
  camera: Camera,
  target: ClickableTarget | null,
  foot: Vector<2>
): boolean => {
  const atlas = getAtlas();
  const sprite =
    target?.domain === "structure"
      ? atlas?.sprites.get(target.type)
      : undefined;
  if (atlas == null || sprite == null) {
    return foot.inBounds([canvas.width, canvas.height]);
  }

  const pxPerTile = 2 ** camera.zoom;
  const { topLeft, dimensions } = spriteRect(
    { atlas, textured: usesTextures(pxPerTile) },
    sprite,
    foot,
    pxPerTile
  );
  const bottomRight = topLeft.copy().add(dimensions);
  return (
    bottomRight.x() > 0 &&
    bottomRight.y() > 0 &&
    topLeft.x() < canvas.width &&
    topLeft.y() < canvas.height
  );
};

const POPOVER_GAP_PX = 8;

/**
 * The top left corner for a popover of `size` belonging to a target standing at
 * `foot`: centred below it, or above it when there is no room below, and never
 * outside the canvas.
 */
const popoverPosOf = (
  foot: Vector<2>,
  size: Vector<2>,
  canvas: HTMLCanvasElement
): Vector<2> => {
  const below = foot.y() + POPOVER_GAP_PX;
  const fitsBelow = below + size.y() <= canvas.height;
  return Vector.create(
    clamp(foot.x() - size.x() / 2, 0, Math.max(0, canvas.width - size.x())),
    clamp(
      fitsBelow ? below : foot.y() - POPOVER_GAP_PX - size.y(),
      0,
      Math.max(0, canvas.height - size.y())
    )
  ).round();
};

const entityRunFor = (
  target: Extract<ClickableTarget, { domain: "entity" }>,
  world: World,
  order: (task: Task) => void,
  dialog: Stateful<Dialog | null>,
  send: (message: ClientMessage) => void
) => {
  const { type, id } = target;
  // Players and items have nothing to click for.
  if (type === "player" || type === "item") return null;

  const options: SelectOption<() => void>[] = [];
  if (getDataConfig().drops.entities.has(type)) {
    options.push({
      label: "Pick up",
      value: () => {
        order({ type: "gatherEntity", id });
      },
    });
  }
  const dismantling =
    world.entities.optGet(id, "process")?.type === "dismantling";
  if (isWorkable(world, id)) {
    // Working what is being taken apart is the dismantling.
    options.push({
      label: dismantling ? "Dismantle" : "Work",
      value: () => {
        order({ type: "workProcess", processor: target.id });
      },
    });
  }
  if (dismantling) {
    options.push({
      label: "Cancel dismantle",
      value: () => {
        send({
          type: "processAction",
          processor: id,
          action: { type: "end" },
        });
      },
    });
  }
  if (isDismantlable(world, id)) {
    options.push({
      label: "Dismantle",
      value: () => {
        send({
          type: "processAction",
          processor: id,
          action: { type: "dismantle" },
        });
        // The player sets about it at once.
        order({ type: "workProcess", processor: id });
      },
    });
  }
  options.push({
    label: "Details",
    value: () => {
      openDialog(dialog, { type, entityId: id });
    },
  });
  return clickableSelect(target.type, options, choose => {
    choose();
  });
};

/** What a click does: offers options, acts straight away, or nothing. */
const runFor = (
  details: PointerDetails,
  world: World,
  order: (task: Task) => void,
  dialog: Stateful<Dialog | null>,
  send: (message: ClientMessage) => void
): AnyClickableSelect | ClickableCallback | null => {
  if (details.target?.domain === "entity") {
    return entityRunFor(details.target, world, order, dialog, send);
  }
  const gatherable = gatherableAt(details, world);
  return gatherable != null
    ? clickableSelect(
        gatherable.title,
        [{ label: "Gather", value: gatherable.task }],
        order
      )
    : null;
};

/** Acts on what was clicked, showing a popover where there are options. */
const renderClickHud = ({
  canvas,
  camera,
  pointerDetails,
  world,
  playerId,
  dialog,
  send,
}: ClientSystemContext): void => {
  const order = (task: Task) => {
    if (playerId != null) {
      send({
        type: "taskAction",
        id: playerId,
        action: { type: "add", tasks: [task] },
      });
    }
  };

  // A new click takes over from the one whose popover is up.
  const details = pointerDetails.value.clicked
    ? pointerDetails.value
    : shown?.details;
  const run =
    details != null ? runFor(details, world, order, dialog, send) : null;

  if (details == null || run == null) {
    dismiss();
    return;
  }

  // Nothing offers a callback yet.
  /* v8 ignore next 4 */
  if (run.type !== "select") {
    dismiss();
    run.onClick();
    return;
  }

  // A target stands where it is now; a terrain click stays where it landed.
  const worldPos =
    details.target != null
      ? footPosOf(world, details.target)
      : details.worldPos;
  const foot =
    worldPos != null ? toCanvasCoords(canvas, camera, worldPos) : null;
  if (foot == null || !isOnScreen(canvas, camera, details.target, foot)) {
    dismiss();
    return;
  }

  // Every click makes a new `details`, so this is one popover per click.
  if (shown?.details !== details) {
    dismiss();
    shown = showPopover(details, run);
  }

  const [left, top] = popoverPosOf(
    foot,
    Vector.create(shown.popover.offsetWidth, shown.popover.offsetHeight),
    canvas
  ).toArray();
  shown.popover.style.left = `${left}px`;
  shown.popover.style.top = `${top}px`;
};

/**
 * Shows the HUD for what the player is doing. Picking a target comes first,
 * while there is one to pick; otherwise it's for what they clicked.
 */
export const renderHUD: ClientSystem = args => {
  paintUiTextures();

  const picked = args.picking.value;
  if (picked == null) {
    hidePickingHud();
    renderClickHud(args);
  } else {
    dismiss();
    renderPickingHud(args, picked);
  }
};
