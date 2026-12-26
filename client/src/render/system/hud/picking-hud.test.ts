import {
  buildingTiers,
  buildingTypes,
  conduitTypes,
  createPlayer,
  createRobot,
  defaultWorldConfig,
  itemTypes,
  placedAt,
  placementAt,
  regionPosToId,
  setWorldConfig,
  termsOf,
  tiles,
  tileToId,
  unsafeRegionPos,
  World,
  type ClientMessage,
  type PlacedKind,
  type Pos,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement, toElement } from "niall-utils/ui";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import {
  INITIAL_POINTER_DETAILS,
  type PointerDetails,
} from "../../../input/clickable.ts";
import { Keyboard } from "../../../input/keyboard.ts";
import type { PickedTask, Picking } from "../../../input/picking.ts";
import type { ClientSystemContext } from "../../../system.ts";
import type { Dialog } from "../../../ui/dialog/dialog.ts";
import { createStateful } from "../../../ui/types.ts";
import { getAtlas, type Atlas } from "../../atlas.ts";
import { PILE_SPRITE } from "../../sprites/pile-sprites.ts";
import { portSpriteNames } from "../../sprites/port-sprites.ts";
import { refusedAtlas } from "../../sprites/refused-atlas.ts";
import {
  conduitSpriteNames,
  pumpSpriteName,
} from "../../sprites/structure-sprites.ts";
import {
  FADE_SEC,
  previewSpritesOf,
  REFUSED_ALPHA,
  REFUSED_LIGHTEST,
  renderPickingHud,
} from "./picking-hud.ts";
import { addTestDialog } from "#test/dialog";
import {
  atlasOf,
  CANVAS_SIZE,
  createFakeContext,
  createSystemArgs,
  spriteOf,
  TILE_SIZE,
} from "#test/render";

vi.mock("../../atlas.ts", () => ({ getAtlas: vi.fn() }));
vi.mock(import("@colony-builder/shared"), async importOriginal => {
  const original = await importOriginal();
  return { ...original, placementAt: vi.fn(original.placementAt) };
});
// Turning the art red is not under test here, only that it is asked for.
vi.mock("../../sprites/refused-atlas.ts", () => ({
  refusedAtlas: vi.fn((atlas: Atlas) => atlas),
}));

const { placeables } = defaultWorldConfig.placing;

// One which goes anywhere, and is previewed where the pointer is.
const itemType =
  itemTypes.find(tpe => {
    const found = placeables[tpe];
    return (
      found?.rules.length === 0 &&
      found.kind.domain !== "port" &&
      found.kind.type !== "pile"
    );
  }) ?? raise(new Error("Nothing can be placed anywhere"));
const placeable = placeables[itemType] ?? raise(new Error("Not placeable"));
const placedKind =
  placeable.kind.domain !== "port"
    ? placeable.kind
    : raise(new Error("A port is not previewed under the pointer"));
const [, sprite] = previewSpritesOf(placedKind);
const placing: PickedTask = { type: "place", kind: placedKind };

// The item which goes down as a pile, and what placing it takes.
const pileItem =
  itemTypes.find(tpe => placeables[tpe]?.kind.type === "pile") ??
  raise(new Error("Nothing places a pile"));
const pilePlaceable = placeables[pileItem] ?? raise(new Error("Not placeable"));
const pileCost = pilePlaceable.cost;

// A conduit, the item which lays it, and the kind of thing that is.
const [conduit] = conduitTypes;
const conduitItem =
  itemTypes.find(tpe => placeables[tpe]?.kind.type === conduit) ??
  raise(new Error(`Nothing lays a ${conduit}`));
const conduitKind: PlacedKind = { domain: "structure", type: conduit };

describe("previewSpritesOf", () => {
  it("shows an entity facing the viewer", () => {
    expect(previewSpritesOf({ domain: "entity", type: "robot" })).toEqual([
      "shadow",
      "robot_down",
    ]);
  });

  it("shows a structure as itself", () => {
    expect(previewSpritesOf({ domain: "structure", type: conduit })).toEqual([
      "shadow_small",
      conduit,
    ]);
  });

  it("throws on a kind it does not know", () => {
    // as-never-needed: it has to be outside `PlacedKind`, so no typed value fits.
    const unknownKind = { domain: "unknown" } as never;

    expect(() => previewSpritesOf(unknownKind)).toThrow("Value not exhausted");
  });
});

describe("renderPickingHud", () => {
  // The world position in the middle of the canvas.
  const worldPos: Pos = [0, 0];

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

  // The player picking for themself, unless `forRobot` is set.
  const setup = (
    picked: PickedTask = placing,
    {
      forRobot = false,
      ...overrides
    }: Partial<ClientSystemContext> & { forRobot?: boolean } = {}
  ) => {
    const world = new World();
    // Ground which can take what is placed, all round the pointer.
    const ground =
      tiles.find(tile => tile !== "water") ??
      raise(new Error("Every tile is water"));
    for (const region of [-1, 0].flatMap(x =>
      [-1, 0].map(y => unsafeRegionPos([x, y]))
    )) {
      world.terrain.add(
        regionPosToId(region),
        Array.from(
          { length: defaultWorldConfig.world.regionSideLength ** 2 },
          () => tileToId(ground)
        )
      );
    }
    const playerId = createPlayer(world);
    world.entities.add(playerId, "inventory", {
      items: { [itemType]: { count: placeable.cost } },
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
      camera: { center: [0, 0], zoom: 4 },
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
  const click = ({ pointerDetails }: ClientSystemContext) => {
    pointerDetails.setValue({ ...pointerDetails.value, clicked: true });
  };
  const refuseEverywhere = () => {
    placeable.rules.push({ type: "allowedTiles", tiles: [] });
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
    expect(least).toBeGreaterThan(0);
    expect(ctx.globalAlpha).toBe(1);
  });

  it("lays red over a refused preview, stronger and then lighter", () => {
    const { args, run, alphas } = setup();
    const allow = refuseEverywhere();

    for (const quarter of [1, 3]) {
      args.time.now = (quarter * FADE_SEC) / 4;
      run();
    }
    allow();

    expect(refusedAtlas).toHaveBeenCalled();
    // Each time: the preview, steady, then the red over it.
    const [under, strongest, stillUnder, lightest] = alphas;
    expect([under, stillUnder]).toEqual([REFUSED_ALPHA, REFUSED_ALPHA]);
    expect(strongest).toBeCloseTo(REFUSED_ALPHA);
    expect(lightest).toBeCloseTo(REFUSED_ALPHA * REFUSED_LIGHTEST);
  });

  it("holds a refused preview by the pointer, not lined up with any tile", () => {
    const { args, run, context } = setup();
    args.pointerDetails.setValue({
      target: null,
      worldPos: [0.3, 0.2],
      clicked: false,
    });
    const allow = refuseEverywhere();

    run();
    allow();

    const [, , , , , x, y] = context.drawImage.mock.calls[0] ?? [];
    expect([x, y]).toEqual([
      Math.round(CANVAS_SIZE[0] / 2 + 0.3 * TILE_SIZE - TILE_SIZE / 2),
      Math.round(CANVAS_SIZE[1] / 2 + 0.2 * TILE_SIZE - TILE_SIZE),
    ]);
  });

  it("leaves a preview which is allowed its own colours", () => {
    vi.mocked(refusedAtlas).mockClear();
    const { run } = setup();

    run();

    expect(refusedAtlas).not.toHaveBeenCalled();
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
      type: "taskAction",
      id: playerId,
      action: {
        type: "add",
        tasks: [{ type: "place", kind: placeable.kind, target: worldPos }],
      },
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

  // What it takes of a `setup` to see whether picking stops.
  interface Stoppable {
    args: ClientSystemContext;
    run: () => void;
    send: Mock<(message: ClientMessage) => void>;
  }
  const expectStopped = ({ args, run, send }: Stoppable) => {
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
    picking.args.world.entities.add(picking.playerId, "inventory", {
      items: {},
    });

    expectStopped(picking);
  });

  it("keeps picking for a kind which nothing places, as it takes nothing", () => {
    setWorldConfig({
      ...defaultWorldConfig,
      placing: { ...defaultWorldConfig.placing, placeables: {} },
    });
    const { args, picking, run } = setup({
      type: "place",
      kind: conduitKind,
    });

    run();
    setWorldConfig(defaultWorldConfig);

    expect(args.picking.value).toEqual(picking);
    expect(alert.hidden).toBe(false);
  });

  describe("placing a pile", () => {
    const pile: PickedTask = { type: "place", kind: pilePlaceable.kind };

    // The player picking where to put a pile, holding `count` of its item.
    const holding = (count: number, zoom: number = 4) => {
      vi.mocked(getAtlas).mockReturnValue(
        atlasOf({ [PILE_SPRITE]: spriteOf({ ground: TILE_SIZE }) })
      );
      const picking = setup(pile, { camera: { center: [0, 0], zoom } });
      picking.args.world.entities.add(picking.playerId, "inventory", {
        items: { [pileItem]: { count } },
      });
      return picking;
    };

    it("previews it over the whole of the tile under the pointer", () => {
      const { args, run, context } = holding(pileCost);
      args.pointerDetails.setValue({
        target: null,
        worldPos: [0.75, 0.25],
        clicked: false,
      });

      run();

      // The tile whose top left corner is in the middle of the canvas.
      const [, , , , , x, y, width] = context.drawImage.mock.calls[0] ?? [];
      expect([x, y, width]).toEqual([
        CANVAS_SIZE[0] / 2,
        CANVAS_SIZE[1] / 2,
        TILE_SIZE,
      ]);
    });

    it("holds it by the pointer where it can't go", () => {
      const { args, run, context } = holding(pileCost);
      // Ground which isn't loaded, so nothing can go on it.
      args.pointerDetails.setValue({
        target: null,
        worldPos: [1000.25, 1000.5],
        clicked: false,
      });

      run();

      const [, , , , , x, y] = context.drawImage.mock.calls[0] ?? [];
      expect([x, y]).toEqual([
        CANVAS_SIZE[0] / 2 + (1000.25 - 0.5) * TILE_SIZE,
        CANVAS_SIZE[1] / 2 + (1000.5 - 0.5) * TILE_SIZE,
      ]);
    });

    it("previews the smaller square it draws as, zoomed out", () => {
      const { run, context } = holding(pileCost, 2);

      run();

      const [, , width] = context.fillRect.mock.calls[0] ?? [];
      expect(width).toBe(2 ** 2 / 2);
    });

    it("stops once the player holds too little to make one", () => {
      expectStopped(holding(pileCost - 1));
    });
  });

  describe("placing a building", () => {
    const [building] = buildingTypes;
    const kind: PlacedKind = { domain: "entity", type: building };
    // What it takes, with the tool held rather than used up.
    const needed = Object.fromEntries(
      (termsOf(kind)?.needs ?? []).map(({ type, count }) => [
        type,
        { count: Math.max(count, 1) },
      ])
    );

    const placingIt = (
      picked: PickedTask = { type: "place", kind },
      overrides: Partial<ClientSystemContext> = {}
    ) => {
      const [across, down] = defaultWorldConfig.entities.bounds[building];
      vi.mocked(getAtlas).mockReturnValue(
        atlasOf({
          [`${building}_${buildingTiers[0]}`]: spriteOf({
            ground: down * TILE_SIZE,
            rows: down,
            cols: across,
          }),
          ...Object.fromEntries(
            portSpriteNames.map(name => [name, spriteOf({ ground: TILE_SIZE })])
          ),
        })
      );
      const picking = setup(picked, overrides);
      picking.args.world.entities.add(picking.playerId, "inventory", {
        items: needed,
      });
      return picking;
    };

    it("orders the building on the target clicked, then stops", () => {
      const { args, run, playerId, send } = placingIt();
      // Well inside the region, as a building covers tiles round the pointer.
      const inside: Pos = [8, 8];
      args.pointerDetails.setValue({
        target: null,
        worldPos: inside,
        clicked: false,
      });
      click(args);

      run();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [{ type: "place", kind, target: inside }],
        },
      });
      expect(args.picking.value).toBeNull();
    });

    it("stops once the player no longer holds what it takes", () => {
      const picking = placingIt();
      picking.args.world.entities.add(picking.playerId, "inventory", {
        items: {},
      });

      expectStopped(picking);
    });

    it("previews it over the whole tiles it will take", () => {
      const { run, context } = placingIt();

      run();

      const [, , , , , x, y, width, height] =
        context.drawImage.mock.calls[0] ?? [];
      const { position, bounds } = placedAt(kind, worldPos);
      const [left, top] = vector.sub(position, vector.divide(bounds, 2));
      expect([x, y, width, height]).toEqual([
        CANVAS_SIZE[0] / 2 + left * TILE_SIZE,
        CANVAS_SIZE[1] / 2 + top * TILE_SIZE,
        bounds[0] * TILE_SIZE,
        bounds[1] * TILE_SIZE,
      ]);
    });

    it("holds it centred on the pointer where it can't go", () => {
      const { args, run, context } = placingIt();
      // Ground which isn't loaded, so nothing can go on it.
      args.pointerDetails.setValue({
        target: null,
        worldPos: [1000.25, 1000.5],
        clicked: false,
      });

      run();

      const [across, down] = defaultWorldConfig.entities.bounds[building];
      const [, , , , , x, y] = context.drawImage.mock.calls[0] ?? [];
      expect([x, y]).toEqual([
        CANVAS_SIZE[0] / 2 + (1000.25 - across / 2) * TILE_SIZE,
        CANVAS_SIZE[1] / 2 + (1000.5 - down / 2) * TILE_SIZE,
      ]);
    });

    it("previews its body alone, with no ports", () => {
      const { run, context } = placingIt();

      run();

      expect(context.drawImage).toHaveBeenCalledOnce();
    });

    it("previews it as one flat square, zoomed out", () => {
      const { run, context } = placingIt(undefined, {
        camera: { center: [0, 0], zoom: 2 },
      });

      run();

      expect(context.fillRect).toHaveBeenCalledOnce();
      expect(context.drawImage).not.toHaveBeenCalled();
    });
  });

  describe("placing a port", () => {
    const [building] = buildingTypes;
    const portItem =
      itemTypes.find(tpe => {
        const found = placeables[tpe];
        return found?.kind.domain === "port" && found.kind.type === "input";
      }) ?? raise(new Error("Nothing places a port"));
    const portKind =
      placeables[portItem]?.kind ?? raise(new Error("Not placeable"));
    const portPlacing: PickedTask = { type: "place", kind: portKind };
    const bounds = defaultWorldConfig.entities.bounds[building];
    // The corner of a building, and a point just inside its right edge, level
    // with its top tile.
    const corner: Pos = [6, 6];
    const byBuilding = vector.add(corner, [bounds[0] - 0.1, 0.4]);

    // The player picking where to put a port, holding one, with a building
    // standing if `built`, and the pointer at `pointer`.
    const placingPort = (pointer: Pos, built = true) => {
      vi.mocked(getAtlas).mockReturnValue(
        atlasOf(
          Object.fromEntries(
            portSpriteNames.map(name => [name, spriteOf({ ground: TILE_SIZE })])
          )
        )
      );
      const picking = setup(portPlacing);
      const { args, playerId } = picking;
      args.world.entities.add(playerId, "inventory", {
        items: { [portItem]: { count: 1 } },
      });
      if (built) {
        args.world.entities.spawn({
          type: building,
          position: vector.add(corner, vector.divide(bounds, 2)),
          bounds,
        });
        args.world.indexEntities();
      }
      args.pointerDetails.setValue({
        target: null,
        worldPos: pointer,
        clicked: false,
      });
      return picking;
    };

    it("previews it on the edge of the building nearest the pointer", () => {
      const { run, context, alphas } = placingPort(byBuilding);

      run();

      // Standing on the bottom edge of the building's top right tile.
      const [right, bottom] = vector.add(corner, [bounds[0] - 0.5, 1]);
      const [, , , , , x, y, width] = context.drawImage.mock.calls[0] ?? [];
      expect([x, y, width]).toEqual([
        CANVAS_SIZE[0] / 2 + right * TILE_SIZE - TILE_SIZE / 2,
        CANVAS_SIZE[1] / 2 + bottom * TILE_SIZE - TILE_SIZE,
        TILE_SIZE,
      ]);
      expect(alphas[0]).not.toBe(REFUSED_ALPHA);
    });

    it("previews it faintly by the pointer where no building will take it", () => {
      const { run, context, alphas } = placingPort([0, 0], false);

      run();

      // Centred on the pointer, which is in the middle of the canvas.
      const [, , , , , x, y, width] = context.drawImage.mock.calls[0] ?? [];
      expect([x, y, width]).toEqual([
        CANVAS_SIZE[0] / 2 - TILE_SIZE / 2,
        CANVAS_SIZE[1] / 2 + 0.5 * TILE_SIZE - TILE_SIZE,
        TILE_SIZE,
      ]);
      expect(alphas[0]).toBe(REFUSED_ALPHA);
    });

    it("orders the port on the spot clicked, then stops", () => {
      const { args, run, playerId, send } = placingPort(byBuilding);
      click(args);

      run();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [{ type: "place", kind: portKind, target: byBuilding }],
        },
      });
      expect(args.picking.value).toBeNull();
    });

    it("keeps picking after a click where no building will take it", () => {
      const { args, picking, run, send } = placingPort([0, 0], false);
      click(args);

      run();

      expect(send).not.toHaveBeenCalled();
      expect(args.picking.value).toEqual(picking);
    });

    it("stops once the player no longer holds one", () => {
      const picking = placingPort(byBuilding);
      picking.args.world.entities.add(picking.playerId, "inventory", {
        items: {},
      });

      expectStopped(picking);
    });
  });

  describe("placing a run of a conduit", () => {
    const start: Pos = [1.5, 1.5];
    // Ground which can take it.
    const ground =
      tiles.find(tile => tile !== "water") ??
      raise(new Error("Every tile is water"));

    // The player picking a run, holding `held` of the item which lays it, with
    // the pointer at `pointer`. Zoomed out, each stretch is flat rectangles.
    const laying = (
      picked: PickedTask,
      held: number,
      pointer: Pos,
      overrides: Partial<ClientSystemContext> & { forRobot?: boolean } = {}
    ) => {
      vi.mocked(getAtlas).mockReturnValue(
        atlasOf(
          Object.fromEntries(
            conduitSpriteNames(conduit).map(name => [
              name,
              spriteOf({ ground: TILE_SIZE }),
            ])
          )
        )
      );
      const picking = setup(picked, {
        camera: { center: [0, 0], zoom: 2 },
        ...overrides,
      });
      const { playerId, args } = picking;
      args.world.terrain.add(
        regionPosToId(unsafeRegionPos([0, 0])),
        Array.from(
          { length: defaultWorldConfig.world.regionSideLength ** 2 },
          () => tileToId(ground)
        )
      );
      args.world.entities.add(playerId, "inventory", {
        items: { [conduitItem]: { count: held } },
      });
      args.pointerDetails.setValue({
        target: null,
        worldPos: pointer,
        clicked: false,
      });
      return picking;
    };
    const started: PickedTask = { type: "place", kind: conduitKind, start };
    // Four tiles along the row of the start, both ends included.
    const along: Pos = [4.5, 1.5];

    it("only sets where it starts with the first click, sending nothing", () => {
      const { args, run, send } = laying(
        { type: "place", kind: conduitKind },
        5,
        start
      );
      click(args);

      run();

      expect(send).not.toHaveBeenCalled();
      expect(args.picking.value).toMatchObject({
        type: "place",
        kind: conduitKind,
        start,
      });
    });

    it("previews the one tile a run would start on, before it is started", () => {
      const { run, context } = laying(
        { type: "place", kind: conduitKind },
        5,
        start
      );

      run();

      expect(context.fillRect).toHaveBeenCalledOnce();
    });

    it("previews every stretch of the run so far", () => {
      const line = laying(started, 9, along);
      const turn = laying(started, 9, [4.5, 3.5]);

      line.run();
      turn.run();

      // Each stretch is its first tile, then the rest of it.
      expect(line.context.fillRect).toHaveBeenCalledTimes(2);
      expect(turn.context.fillRect).toHaveBeenCalledTimes(4);
    });

    it("sends the whole run with the second click, then stops", () => {
      const { args, run, send, playerId } = laying(started, 4, along);
      click(args);

      run();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [
            {
              type: "place",
              kind: conduitKind,
              target: start,
              end: along,
              facings: { from: "right", to: "right" },
            },
          ],
        },
      });
      expect(args.picking.value).toBeNull();
    });

    // A keyboard on which R has just gone down.
    const pressingR = () => {
      const keyboard = new Keyboard();
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { code: "KeyR", bubbles: true })
      );
      return keyboard;
    };

    it("turns where the run starts with R, keeping it as it is set", () => {
      const picking = { type: "place", kind: conduitKind } as const;
      const { args, run } = laying(picking, 5, start, {
        keyboard: pressingR(),
      });
      click(args);

      run();

      expect(args.picking.value).toMatchObject({
        start,
        chosen: { from: "down" },
      });
    });

    it("turns where the run ends with R, once it is started", () => {
      const { args, run } = laying(started, 9, [4.5, 3.5], {
        keyboard: pressingR(),
      });

      run();

      expect(args.picking.value).toMatchObject({
        chosen: { to: "right" },
      });
    });

    it("sends nothing for a run the player can't pay for all of", () => {
      const { args, run, send } = laying(started, 3, along);
      click(args);

      run();

      expect(send).not.toHaveBeenCalled();
      expect(args.picking.value).not.toBeNull();
    });

    it("sends nothing for a run where something is in the way", () => {
      const { args, run, send } = laying(started, 4, along);
      args.world.structures.addStructureAt([3.5, 1.5], {
        type: conduit,
        data: {
          facing: "down",
          length: defaultWorldConfig.world.subTileSideLength,
        },
      });
      click(args);

      run();

      expect(send).not.toHaveBeenCalled();
    });

    it("lets a robot be sent to lay a run it can't pay for yet", () => {
      const { args, run, send } = laying(started, 0, along, { forRobot: true });
      click(args);

      run();

      expect(send).toHaveBeenCalledOnce();
    });

    it("stops once the player holds none of what lays it", () => {
      expectStopped(laying(started, 0, along));
    });
  });

  it("previews a pump facing the way it was turned", () => {
    const pumpItem =
      itemTypes.find(tpe => placeables[tpe]?.kind.domain === "pump") ??
      raise(new Error("Nothing places a pump"));
    const pump = placeables[pumpItem] ?? raise(new Error("Not placeable"));
    const name = pumpSpriteName("left");
    vi.mocked(getAtlas).mockReturnValue(
      atlasOf({ [name]: spriteOf({ ground: TILE_SIZE }) })
    );
    // Allowed on any ground, for as long as the preview is drawn.
    const rules = pump.rules.splice(0);
    const { args, run, context, playerId } = setup({
      type: "place",
      kind: { domain: "pump", type: "pump" },
      chosen: { from: "left" },
    });
    args.world.entities.add(playerId, "inventory", {
      items: { [pumpItem]: { count: pump.cost } },
    });

    run();
    pump.rules.push(...rules);

    expect(context.drawImage).toHaveBeenCalledOnce();
  });

  it("shows a pump which can't go there, facing right", () => {
    const name = pumpSpriteName("right");
    vi.mocked(getAtlas).mockReturnValue(
      atlasOf({ [name]: spriteOf({ ground: TILE_SIZE }) })
    );
    const pumpItem =
      itemTypes.find(tpe => placeables[tpe]?.kind.domain === "pump") ??
      raise(new Error("Nothing places a pump"));
    // Refused everywhere, for as long as the preview is drawn.
    const rules = placeables[pumpItem]?.rules ?? [];
    rules.push({ type: "allowedTiles", tiles: [] });
    const { args, run, context, playerId } = setup({
      type: "place",
      kind: { domain: "pump", type: "pump" },
    });
    args.world.entities.add(playerId, "inventory", {
      items: { [pumpItem]: { count: 1 } },
    });

    run();
    rules.pop();

    // Itself, and the red over it.
    expect(context.drawImage).toHaveBeenCalledTimes(2);
  });

  it("throws on a placement it does not know", () => {
    // as-never-needed: it has to be outside `Placement`, so no typed value fits.
    const unknownPlacement = { type: "unknown", needs: [] } as never;
    vi.mocked(placementAt).mockReturnValueOnce(unknownPlacement);
    const { run } = setup();

    expect(run).toThrow("Value not exhausted");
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
