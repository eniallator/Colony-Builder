import {
  getWorldConfig,
  isDismantlable,
  isWorkable,
  type Pos,
  type Task,
  type World,
} from "@colony-builder/shared";
import { checkExhausted, type NonEmptyArray } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { addListener, toElement } from "niall-utils/ui";
import { vector } from "vectyped/functional";

import { getClientConfig } from "../../../config/index.ts";
import {
  clickableSelect,
  type AnyClickableSelect,
  type ClickableCallback,
  type ClickableTarget,
  type PointerDetails,
  type SelectOption,
} from "../../../input/clickable.ts";
import { gatherableAt } from "../../../input/picking.ts";
import type { ClientSystem, ClientSystemContext } from "../../../system.ts";
import { openDialog } from "../../../ui/dialog/dialog.ts";
import { paintUiTextures } from "../../../ui/ui-textures.ts";
import { getAtlas } from "../../atlas.ts";
import { pxPerTileOf, toCanvasCoords, type Camera } from "../../camera.ts";
import { usesTextures } from "../../sprites/sprite.ts";
import { spriteRect } from "../painter.ts";
import { hidePickingHud, renderPickingHud } from "./picking-hud.ts";

interface Shown {
  // The click this popover belongs to.
  details: PointerDetails;
  popover: HTMLElement;
}

// The popover on screen, if any. At most one exists at a time.
let shown: Shown | null = null;

// Takes down the popover, if one is up.
export const dismissClickHud = (): void => {
  shown?.popover.remove();
  shown = null;
};

/**
 * Dismisses the popover on a pointer press anywhere outside it, or on Escape.
 * The popover is manual (not light-dismissing) so that the press which opened
 * it is not also what closes it. Set up once; the listeners act on whatever
 * popover is shown.
 */
export const setupClickHud = (): void => {
  addListener(document.body, "pointerdown", ({ target }) => {
    if (!(target instanceof Node && shown?.popover.contains(target))) {
      dismissClickHud();
    }
  });
  addListener(document.body, "keydown", ({ code }) => {
    if (code === "Escape") dismissClickHud();
  });
};

// Where `target` stands in the world, if it is still there.
export const footPosOf = (
  world: World,
  target: ClickableTarget
): Pos | undefined => {
  switch (target.domain) {
    case "entity":
      return world.entities.optGet(target.id, "position");

    case "structure":
      return world.structures.optGetStructure(target.regionId, target.subTileId)
        ?.worldPos;

    default:
      return checkExhausted(target);
  }
};

const showPopover = (
  details: PointerDetails,
  select: AnyClickableSelect
): Shown => {
  const popover = toElement(`
    <div class="click-popover" popover="manual">
      <div class="click-popover-title">${select.title}</div>
    </div>
  `);

  for (const { label, value } of select.options) {
    const button = toElement(`<button type="button">${label}</button>`);
    addListener(button, "click", () => {
      select.onSelect(value);
      dismissClickHud();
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
  foot: Pos
): boolean => {
  const atlas = getAtlas();
  const sprite =
    target?.domain === "structure"
      ? atlas?.sprites.get(target.type)
      : undefined;
  if (atlas == null || sprite == null) {
    return vector.inBounds(foot, [canvas.width, canvas.height], 0);
  }

  const pxPerTile = pxPerTileOf(camera);
  const { topLeft, dimensions } = spriteRect(
    { atlas, textured: usesTextures(pxPerTile) },
    sprite,
    foot,
    pxPerTile
  );
  // On the canvas if some of it is past the canvas's top left corner and its
  // top left is short of the far edge, both strictly.
  const bottomRight = vector.add(topLeft, dimensions);
  const farEdge = vector.sub([canvas.width, canvas.height], topLeft);
  return vector.getMin(bottomRight) > 0 && vector.getMin(farEdge) > 0;
};

const POPOVER_GAP_PX = 8;

/**
 * The top left corner for a popover of `size` belonging to a target standing at
 * `foot`: centred below it, or above it when there is no room below, and never
 * outside the canvas.
 */
const popoverPosOf = (foot: Pos, size: Pos, canvas: HTMLCanvasElement): Pos => {
  const [width, height] = size;
  const below = vector.add(foot, [-width / 2, POPOVER_GAP_PX]);
  const fitsBelow = below[1] + height <= canvas.height;
  const topLeft = fitsBelow
    ? below
    : vector.sub(foot, [width / 2, POPOVER_GAP_PX + height]);
  const room = pipe(
    [canvas.width, canvas.height],
    vector.sub(size),
    vector.max(0)
  );
  return pipe(topLeft, vector.clamp(0, room), vector.round());
};

const entityRunFor = (
  target: Extract<ClickableTarget, { domain: "entity" }>,
  { world, dialog, playerId, send }: ClientSystemContext,
  order: (...tasks: NonEmptyArray<Task>) => void
) => {
  const { type, id } = target;
  // Players and items have nothing to click for.
  if (type === "player" || type === "item") return null;

  const options: SelectOption<() => void>[] = [];
  if (getWorldConfig().drops.entities[type] != null) {
    options.push({
      label: "Pick up",
      value: () => {
        order({ type: "gather", target: { domain: "entity", id } });
      },
    });
  }
  const work: Task = { type: "workProcess", processor: id };
  const tasks =
    playerId != null
      ? world.entities.optGet(playerId, "taskList")?.tasks
      : undefined;
  // The player's own orders to work it.
  const [working, ...alsoWorking] = [...(tasks ?? [])].flatMap(
    ([taskId, task]) =>
      task.type === "workProcess" && task.processor === id ? [taskId] : []
  );
  // Either choice for what is being taken apart calls that off.
  if (world.entities.optGet(id, "process")?.type === "dismantling") {
    const callOff: Task = { ...work, action: { type: "end" } };
    options.push(
      {
        label: "Work",
        value: () => {
          order(callOff, work);
        },
      },
      {
        label: "Cancel",
        value: () => {
          order(callOff);
        },
      }
    );
  } else if (playerId != null && working != null) {
    options.push({
      label: "Cancel",
      value: () => {
        send({
          type: "taskAction",
          id: playerId,
          action: { type: "remove", ids: [working, ...alsoWorking] },
        });
      },
    });
  } else if (isWorkable(world, id)) {
    options.push({
      label: "Work",
      value: () => {
        order(work);
      },
    });
  }
  if (isDismantlable(world, id)) {
    options.push({
      label: "Dismantle",
      value: () => {
        order({
          type: "workProcess",
          processor: id,
          action: { type: "dismantle" },
        });
      },
    });
  }
  // A site has nothing to show: what it holds can't be changed.
  if (type !== "site") {
    options.push({
      label: "Details",
      value: () => {
        openDialog(dialog, {
          type: type === "robot" ? "robot" : "process",
          entityId: id,
        });
      },
    });
  }
  return clickableSelect(
    getClientConfig().localisation.entities[type],
    options,
    choose => {
      choose();
    }
  );
};

// What a click does: offers options, acts straight away, or nothing.
const runFor = (
  details: PointerDetails,
  context: ClientSystemContext,
  order: (...tasks: NonEmptyArray<Task>) => void
): AnyClickableSelect | ClickableCallback | null => {
  const gatherable = gatherableAt(details, context.world);
  // A port is offered in place of the building it is on.
  if (
    details.target?.domain === "entity" &&
    gatherable?.task.target.domain !== "port"
  ) {
    return entityRunFor(details.target, context, order);
  }
  return gatherable != null
    ? clickableSelect(
        gatherable.title,
        [{ label: "Gather", value: gatherable.task }],
        order
      )
    : null;
};

// Acts on what was clicked, showing a popover where there are options.
const renderClickHud = (context: ClientSystemContext): void => {
  const { canvas, camera, pointerDetails, world, playerId, send } = context;
  const order = (...tasks: NonEmptyArray<Task>) => {
    if (playerId != null) {
      send({
        type: "taskAction",
        id: playerId,
        action: { type: "add", tasks },
      });
    }
  };

  // A new click takes over from the one whose popover is up.
  const details = pointerDetails.value.clicked
    ? pointerDetails.value
    : shown?.details;
  const run = details != null ? runFor(details, context, order) : null;

  if (details == null || run == null) {
    dismissClickHud();
    return;
  }

  // A callback is run at once, not shown.
  /* v8 ignore next 4 */
  if (run.type !== "select") {
    dismissClickHud();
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
    dismissClickHud();
    return;
  }

  // Every click makes a new `details`, so this is one popover per click.
  if (shown?.details !== details) {
    dismissClickHud();
    shown = showPopover(details, run);
  }

  const [left, top] = popoverPosOf(
    foot,
    [shown.popover.offsetWidth, shown.popover.offsetHeight],
    canvas
  );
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
    dismissClickHud();
    renderPickingHud(args, picked);
  }
};
