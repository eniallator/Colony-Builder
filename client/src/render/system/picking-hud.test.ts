import {
  createPlayer,
  createRobot,
  itemIds,
  placeables,
  World,
  type ClientMessage,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement, toElement } from "niall-utils/ui";
import { Vector } from "vectyped";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  INITIAL_POINTER_DETAILS,
  type PointerDetails,
} from "../../ui/clickable.ts";
import { addTestDialog } from "../../ui/dialog-test-utils.ts";
import type { Dialog } from "../../ui/dialog.ts";
import { Keyboard } from "../../ui/keyboard.ts";
import type { PickedTask, Picking } from "../../ui/picking.ts";
import { createStateful } from "../../ui/types.ts";
import { getAtlas } from "../atlas.ts";
import {
  FADE_SEC,
  previewSpritesOf,
  REFUSED_ALPHA,
  renderPickingHud,
} from "./picking-hud.ts";
import {
  atlasOf,
  CANVAS_SIZE,
  createFakeContext,
  createSystemArgs,
  spriteOf,
  TILE_SIZE,
  type SystemArgs,
} from "./render-test-utils.ts";

vi.mock("../atlas.ts", () => ({ getAtlas: vi.fn() }));

const itemId =
  itemIds.find(id => placeables[id] != null) ??
  raise(new Error("Nothing can be placed"));
const placeable = placeables[itemId] ?? raise(new Error("Not placeable"));
const [, sprite] = previewSpritesOf(placeable);
const placing: PickedTask = { type: "placeItem", itemId };

describe("previewSpritesOf", () => {
  it("shows an entity facing the viewer", () => {
    expect(previewSpritesOf({ domain: "entity", type: "robot" })).toEqual([
      "shadow",
      "robot_down",
    ]);
  });

  it("shows a structure as itself", () => {
    expect(previewSpritesOf({ domain: "structure", type: "tree" })).toEqual([
      "shadow_small",
      "tree",
    ]);
  });

  it("throws on a kind it does not know", () => {
    expect(() => previewSpritesOf({ domain: "unknown" } as never)).toThrow(
      "Value not exhausted"
    );
  });
});

describe("renderPickingHud", () => {
  // The world position in the middle of the canvas.
  const worldPos = Vector.zero(2);

  let alert: HTMLElement;
  let element: HTMLDialogElement;

  beforeEach(() => {
    document.body.replaceChildren(
      toElement(
        '<output id="alert" hidden><span class="message"></span></output>'
      )
    );
    alert = getElement("#alert");
    element = addTestDialog();
    vi.mocked(getAtlas).mockReturnValue(
      atlasOf({ [sprite]: spriteOf({ ground: TILE_SIZE }) })
    );
  });

  /** The player picking for themself, unless `forRobot` is set. */
  const setup = (
    picked: PickedTask = placing,
    {
      forRobot = false,
      ...overrides
    }: Partial<SystemArgs> & { forRobot?: boolean } = {}
  ) => {
    const world = new World();
    const playerId = createPlayer(world);
    world.entities.add(playerId, "inventory", {
      [itemId]: { count: 1, data: true },
    });
    const entityId = forRobot ? createRobot(world) : playerId;
    const picking: Picking = { ...picked, entityId };
    const fake = createFakeContext();
    const alphas: number[] = [];
    fake.context.drawImage.mockImplementation(() => {
      alphas.push(fake.ctx.globalAlpha);
    });
    const send = vi.fn<(message: ClientMessage) => void>();
    const args = createSystemArgs({
      world,
      playerId,
      ctx: fake.ctx,
      camera: { center: Vector.zero(2), zoom: 4 },
      dialog: createStateful<Dialog | null>(null),
      picking: createStateful<Picking | null>(picking),
      pointerDetails: createStateful<PointerDetails>({
        target: null,
        worldPos,
        clicked: false,
      }),
      send,
      ...overrides,
    });
    const run = () => {
      renderPickingHud(args, picking);
    };
    return { args, picking, playerId, entityId, send, run, alphas, ...fake };
  };
  const click = ({ pointerDetails }: SystemArgs) => {
    pointerDetails.setValue({ ...pointerDetails.value, clicked: true });
  };
  const refuseEverywhere = () => {
    const rule = () => false;
    placeable.rules.push(rule);
    return () => placeable.rules.pop();
  };

  it("says what is being picked", () => {
    const { run } = setup({ type: "gather" });

    run();

    expect(alert.hidden).toBe(false);
    expect(alert.textContent).toBe("Picking what to gather");
  });

  it("draws the preview standing under the pointer", () => {
    const { run, context } = setup();

    run();

    const [, , , , , x, y, width] = context.drawImage.mock.calls[0] ?? [];
    expect([x, y, width]).toEqual([
      CANVAS_SIZE[0] / 2 - TILE_SIZE / 2,
      CANVAS_SIZE[1] / 2 - TILE_SIZE,
      TILE_SIZE,
    ]);
  });

  it("fades the preview in and out, leaving the context opaque", () => {
    const { args, run, alphas, ctx } = setup();

    for (const quarter of [0, 1, 3]) {
      args.time.now = (quarter * FADE_SEC) / 4;
      run();
    }

    const [middle, most, least] = alphas;
    expect(most).toBeGreaterThan(middle ?? 1);
    expect(least).toBeLessThan(middle ?? 0);
    expect(most).toBeLessThan(1);
    expect(least).toBeGreaterThan(REFUSED_ALPHA);
    expect(ctx.globalAlpha).toBe(1);
  });

  it("keeps the preview faint where the item is refused", () => {
    const { run, alphas } = setup();
    const allow = refuseEverywhere();

    run();
    allow();

    expect(alphas).toEqual([REFUSED_ALPHA]);
  });

  it("previews nothing for a task which places nothing", () => {
    const { run, context } = setup({ type: "dropInventory" });

    run();

    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it("orders the task on the target clicked, then stops", () => {
    const { args, run, playerId, send, context } = setup();
    click(args);

    run();

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "addTasks",
      id: playerId,
      tasks: [{ type: "placeItem", itemId, target: worldPos }],
    });
    expect(args.picking.value).toBeNull();
    expect(alert.hidden).toBe(true);
    expect(context.drawImage).not.toHaveBeenCalled();
    expect(element.open).toBe(false);
  });

  it("goes back to a robot's dialog once its task is picked", () => {
    const { args, run, entityId, send } = setup(
      { type: "dropInventory" },
      { forRobot: true }
    );
    click(args);

    run();

    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]).toHaveProperty("id", entityId);
    expect(args.dialog.value).toEqual({ type: "robot", entityId });
    expect(element.open).toBe(true);
  });

  it("keeps picking after a click on something which will not do", () => {
    const { args, picking, run, send } = setup();
    click(args);
    const allow = refuseEverywhere();

    run();
    allow();

    expect(send).not.toHaveBeenCalled();
    expect(args.picking.value).toEqual(picking);
  });

  const expectStopped = ({ args, run, send }: ReturnType<typeof setup>) => {
    alert.hidden = false;
    click(args);

    run();

    expect(args.picking.value).toBeNull();
    expect(alert.hidden).toBe(true);
    expect(send).not.toHaveBeenCalled();
  };

  it("gives up on Escape", () => {
    const keyboard = new Keyboard();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true })
    );

    expectStopped(setup(placing, { keyboard }));
  });

  it("stops once the player has none of the item", () => {
    const picking = setup();
    picking.args.world.entities.add(picking.playerId, "inventory", {});

    expectStopped(picking);
  });

  it("lets a robot be told to place what it does not hold yet", () => {
    const { args, run, send } = setup(placing, { forRobot: true });
    click(args);

    run();

    expect(send).toHaveBeenCalledOnce();
  });

  it("stops once the one the task is for has gone", () => {
    const picking = setup({ type: "dropInventory" }, { forRobot: true });
    picking.args.world.entities.despawn(picking.entityId);

    expectStopped(picking);
  });

  it("draws nothing before the pointer is known", () => {
    const { run, context } = setup(placing, {
      pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
    });

    run();

    expect(alert.hidden).toBe(false);
    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it("draws nothing before the atlas loads", () => {
    vi.mocked(getAtlas).mockReturnValue(undefined);
    const { run, context } = setup();

    run();

    expect(context.drawImage).not.toHaveBeenCalled();
  });
});
