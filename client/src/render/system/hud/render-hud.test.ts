import {
  allEntityTypes,
  buildingTypes,
  createPile,
  createPlayer,
  createRobot,
  createSite,
  defaultWorldConfig,
  regionPosToId,
  tiles,
  tileToId,
  unsafeBounds,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  type ClientMessage,
  type EntityId,
  type Pos,
  type StructureData,
} from "@colony-builder/shared";
import { taskListOf } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { getElement, toElement } from "niall-utils/ui";
import { vector } from "vectyped/functional";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { defaultClientConfig } from "../../../config/index.ts";
import {
  INITIAL_POINTER_DETAILS,
  type ClickableTarget,
} from "../../../input/clickable.ts";
import { Keyboard } from "../../../input/keyboard.ts";
import { Mouse } from "../../../input/mouse.ts";
import type { Picking } from "../../../input/picking.ts";
import type { ClientSystem, ClientSystemContext } from "../../../system.ts";
import type { Dialog } from "../../../ui/dialog/dialog.ts";
import { createStateful } from "../../../ui/types.ts";
import { getAtlas, type Atlas, type AtlasSprite } from "../../atlas.ts";
import {
  dismissClickHud,
  footPosOf,
  renderHUD,
  setupClickHud,
} from "./render-hud.ts";
import { addTestDialog } from "#test/dialog";

vi.mock("../../atlas.ts", () => ({ getAtlas: vi.fn() }));

type StructureTarget = Extract<ClickableTarget, { domain: "structure" }>;

const CANVAS_SIZE = [100, 50] as const;

// The space between a structure and its popover.
const POPOVER_GAP = 8;

// The structure the popovers are about, and another of a different type.
const structure: StructureData = { type: "tree" };
const otherStructure: StructureData = { type: "cactus" };

// An entity type which offers no options when clicked.
const entityType =
  allEntityTypes.find(type => type === "player" || type === "item") ??
  raise(new Error("Every entity type offers options"));

// The tiles which can be gathered from, and what each is titled.
const deposits = [
  ["iron_deposit", "Iron Deposit"],
  ["copper_deposit", "Copper Deposit"],
  ["stone", "Stone"],
] as const;
const groundTile =
  tiles.find(tile => deposits.every(([deposit]) => deposit !== tile)) ??
  raise(new Error("Every tile can be gathered from"));

// The structure is two tiles tall and rests on its 30th pixel row (of 32).
const structureSprite = {
  mode: "variants",
  cells: [[0, 0]],
  colour: "#0a0",
  ground: 30,
  rows: 2,
  frames: [],
} satisfies AtlasSprite;

const atlas: Atlas = {
  tileSize: 16,
  ink: { tintBase: 128, outline: "#000000", cut: "#ff00ff" },
  sheet: { width: 16, height: 32 } as ImageBitmap,
  sprites: new Map([[structure.type, structureSprite]]),
};

// Where structures stand is covered by the popover placement tests below.
describe("footPosOf", () => {
  it("is an entity's position", () => {
    const world = new World();
    const position: Pos = [3, 4];
    const id = createPlayer(world, position);

    expect(
      footPosOf(world, { domain: "entity", type: entityType, id })
    ).toEqual(position);
  });

  it("is nowhere for an entity which has gone", () => {
    const world = new World();
    const id = createPlayer(world);
    world.entities.despawn(id);

    expect(
      footPosOf(world, { domain: "entity", type: entityType, id })
    ).toBeUndefined();
  });

  it("throws for a target of a kind it does not know", () => {
    expect(() =>
      // @ts-expect-error the domain is not one of the clickable targets
      footPosOf(new World(), { domain: "unknown" })
    ).toThrow("Value not exhausted");
  });
});

describe("renderHUD", () => {
  const canvas = toElement("<canvas></canvas>");
  canvas.width = CANVAS_SIZE[0];
  canvas.height = CANVAS_SIZE[1];

  const showPopover = vi.fn();
  const send = vi.fn<(message: ClientMessage) => void>();
  const playerId = unsafeEntityId(1);
  const dialog = createStateful<Dialog | null>(null);
  const picking = createStateful<Picking | null>(null);
  const pointerDetails = createStateful(INITIAL_POINTER_DETAILS);
  const sizeSpies: { mockRestore: () => void }[] = [];

  let world: World;
  let camera: { center: Pos; zoom: number };
  let target: StructureTarget;
  let targetPos: Pos;

  beforeAll(() => {
    // jsdom has no Popover API.
    Object.defineProperty(HTMLElement.prototype, "showPopover", {
      value: showPopover,
      configurable: true,
    });
    setupClickHud();
  });

  beforeEach(() => {
    document.body.replaceChildren();
    showPopover.mockReset();
    send.mockReset();
    vi.mocked(getAtlas).mockReset();

    world = new World();
    world.structures.addStructureAt([30, 40], structure);
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    target = {
      domain: "structure",
      type: structure.type,
      regionId,
      subTileId,
    };
    targetPos =
      world.structures.optGetStructure(regionId, subTileId)?.worldPos ??
      raise(new Error("Structure was not added"));

    // Centred on the structure, so it is in the middle of the canvas.
    camera = { center: targetPos, zoom: 0 };
    pointerDetails.setValue(INITIAL_POINTER_DETAILS);
    picking.setValue(null);
    document.body.append(
      toElement(
        '<output id="alert" hidden><span class="message"></span></output>'
      )
    );
  });

  afterEach(() => {
    for (const spy of sizeSpies.splice(0)) spy.mockRestore();
    // Clears any popover left on screen.
    pressEscape();
  });

  const run = (args: Partial<ClientSystemContext> = {}) => {
    const system: ClientSystem = renderHUD;
    system({
      playerId,
      world,
      canvas,
      ctx: canvas.getContext("2d") ?? raise(new Error("No 2d context")),
      camera,
      time: { now: 1, start: 0, lastFrame: 0.99, delta: 0.01 },
      mouse: new Mouse(canvas),
      keyboard: new Keyboard(),
      pointerDetails,
      dialog,
      picking,
      send,
      ...args,
    });
  };

  // jsdom does no layout, so every element is 0x0 unless told otherwise.
  const stubPopoverSize = (width: number, height: number) => {
    sizeSpies.push(
      vi
        .spyOn(HTMLElement.prototype, "offsetWidth", "get")
        .mockReturnValue(width),
      vi
        .spyOn(HTMLElement.prototype, "offsetHeight", "get")
        .mockReturnValue(height)
    );
  };

  const popovers = () =>
    // Not the dialog's own, which is built into the page.
    document.body.querySelectorAll<HTMLElement>(":scope > .click-popover");
  const popover = () => popovers()[0] ?? raise(new Error("No popover shown"));
  const buttons = () => [...popover().querySelectorAll("button")];

  // A frame in which `clicked` was clicked.
  const click = (clicked: ClickableTarget | null, worldPos: Pos = [0, 0]) => {
    pointerDetails.setValue({ target: clicked, worldPos, clicked: true });
    run();
  };
  // A frame without a click, with the mouse over `worldPos`.
  const nextFrame = (worldPos: Pos = [0, 0]) => {
    pointerDetails.setValue({ target: null, worldPos, clicked: false });
    run();
  };
  const pressEscape = () => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Escape", bubbles: true })
    );
  };

  it("throws for a target of a kind it does not know", () => {
    expect(() => {
      // @ts-expect-error the domain is not one of the clickable targets
      click({ domain: "unknown" });
    }).toThrow("Value not exhausted");
  });

  it("takes its popover down when told to", () => {
    stubPopoverSize(10, 10);
    click(target);
    expect(popovers()).toHaveLength(1);

    dismissClickHud();

    expect(popovers()).toHaveLength(0);
  });

  it("does nothing before the pointer is known", () => {
    run();

    expect(popovers()).toHaveLength(0);
  });

  it("does nothing with a target that was not clicked", () => {
    pointerDetails.setValue({ target, worldPos: targetPos, clicked: false });

    run();

    expect(popovers()).toHaveLength(0);
  });

  it("offers nothing for a click with no known position or target", () => {
    pointerDetails.setValue({ target: null, worldPos: null, clicked: true });

    run();

    expect(popovers()).toHaveLength(0);
  });

  it("offers nothing for an entity with nothing to click for", () => {
    click({ domain: "entity", type: entityType, id: unsafeEntityId(42) });
    nextFrame();

    expect(popovers()).toHaveLength(0);
  });

  it("offers only to gather a port of a clicked building", () => {
    const [type] = buildingTypes;
    const position = vector.add(vector.floor(targetPos), 1);
    const id = world.entities.spawn({
      type,
      position,
      bounds: unsafeBounds([2, 2]),
      ports: { inputs: [{ tile: [0, 0], side: "left" }] },
    });
    world.indexEntities();

    click({ domain: "entity", type, id }, targetPos);

    expect(buttons().map(button => button.textContent)).toEqual(["Gather"]);
  });

  describe("a click on a robot", () => {
    let id: EntityId;

    beforeEach(() => {
      id = createRobot(world, targetPos);
      click({ domain: "entity", type: "robot", id });
    });

    const choose = (label: string) => {
      buttons()
        .find(button => button.textContent === label)
        ?.click();
      nextFrame();
    };

    it("offers to pick it up, then to see its details", () => {
      expect(buttons().map(button => button.textContent)).toEqual([
        "Pick up",
        "Details",
      ]);
      expect(send).not.toHaveBeenCalled();
    });

    it("orders the player to gather it on Pick up, then closes", () => {
      choose("Pick up");

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [{ type: "gather", target: { domain: "entity", id } }],
        },
      });
      expect(popovers()).toHaveLength(0);
    });

    it("opens its dialog on Details, then closes", () => {
      const element = addTestDialog();

      choose("Details");

      expect(dialog.value).toEqual({ type: "robot", entityId: id });
      expect(element.open).toBe(true);
      expect(popovers()).toHaveLength(0);
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe("a click on a pile", () => {
    let id: EntityId;

    beforeEach(() => {
      id = createPile(world, targetPos);
      click({ domain: "entity", type: "pile", id });
    });

    it("offers to pick it up, then to work it, then to see its details", () => {
      expect(buttons().map(button => button.textContent)).toEqual([
        "Pick up",
        "Work",
        "Details",
      ]);
    });

    it("opens its dialog on Details, then closes", () => {
      const element = addTestDialog();

      buttons()[2]?.click();

      expect(dialog.value).toEqual({ type: "process", entityId: id });
      expect(element.open).toBe(true);
      expect(popovers()).toHaveLength(0);
    });

    it("orders the player to pick it up on Pick up, then closes", () => {
      buttons()[0]?.click();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [{ type: "gather", target: { domain: "entity", id } }],
        },
      });
      expect(popovers()).toHaveLength(0);
    });

    it("orders the player to work it on Work, then closes", () => {
      buttons()[1]?.click();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [{ type: "workProcess", processor: id }],
        },
      });
      expect(popovers()).toHaveLength(0);
    });
  });

  describe("a click on a building", () => {
    const labels = () => buttons().map(button => button.textContent);

    const spawnSite = () =>
      createSite(world, targetPos, { type: "carpenter" }, { items: {} });

    it("offers to work a site being built, which can't be picked up", () => {
      const id = spawnSite();
      const process = world.entities.get(id, "process");
      if (process.type === "queued") {
        world.entities.add(id, "process", {
          type: "crafting",
          recipe: process.recipe,
          progress: 0,
        });
      }

      click({ domain: "entity", type: "site", id });

      expect(labels()).toEqual(["Work", "Dismantle"]);
    });

    it("has the player dismantle it, once there", () => {
      const id = spawnSite();
      click({ domain: "entity", type: "site", id });

      buttons()
        .find(button => button.textContent === "Dismantle")
        ?.click();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [
            {
              type: "workProcess",
              processor: id,
              action: { type: "dismantle" },
            },
          ],
        },
      });
    });

    describe("being taken apart", () => {
      const spawnDismantling = () => {
        const id = spawnSite();
        world.entities.add(id, "process", {
          type: "dismantling",
          progress: 0.5,
          previous: { type: "idle" },
        });
        click({ domain: "entity", type: "site", id });
        return id;
      };
      const choose = (label: string) => {
        buttons()
          .find(button => button.textContent === label)
          ?.click();
      };

      it("offers to work it or to cancel, not to dismantle it", () => {
        spawnDismantling();

        expect(labels()).toEqual(["Work", "Cancel"]);
      });

      it("has the player end the dismantle, then work it, on Work", () => {
        const id = spawnDismantling();

        choose("Work");

        expect(send).toHaveBeenCalledExactlyOnceWith({
          type: "taskAction",
          id: playerId,
          action: {
            type: "add",
            tasks: [
              { type: "workProcess", processor: id, action: { type: "end" } },
              { type: "workProcess", processor: id },
            ],
          },
        });
      });

      it("has the player only end the dismantle, once there, on Cancel", () => {
        const id = spawnDismantling();

        choose("Cancel");

        expect(send).toHaveBeenCalledExactlyOnceWith({
          type: "taskAction",
          id: playerId,
          action: {
            type: "add",
            tasks: [
              { type: "workProcess", processor: id, action: { type: "end" } },
            ],
          },
        });
      });
    });

    describe("being worked by the player", () => {
      // The player, with an order to work `processor`.
      const spawnWorking = (processor: EntityId) =>
        world.entities.spawn({
          taskList: taskListOf([{ type: "workProcess", processor }], "loop"),
        });

      it("offers to cancel instead of working", () => {
        const id = spawnSite();
        const worker = spawnWorking(id);

        pointerDetails.setValue({
          target: { domain: "entity", type: "site", id },
          worldPos: targetPos,
          clicked: true,
        });
        run({ playerId: worker });

        expect(labels()).toEqual(["Cancel", "Dismantle"]);
      });

      it.each([
        ["there is no player", () => undefined],
        [
          "the player is working something else",
          () => spawnWorking(unsafeEntityId(1000)),
        ],
      ])("offers no Cancel when %s", (_, worker) => {
        const id = spawnSite();
        pointerDetails.setValue({
          target: { domain: "entity", type: "site", id },
          worldPos: targetPos,
          clicked: true,
        });

        run({ playerId: worker() });

        expect(labels()).toEqual(["Dismantle"]);
      });

      it("has the player only drop the work on Cancel", () => {
        const id = spawnSite();
        const worker = spawnWorking(id);
        pointerDetails.setValue({
          target: { domain: "entity", type: "site", id },
          worldPos: targetPos,
          clicked: true,
        });
        run({ playerId: worker });

        buttons()
          .find(button => button.textContent === "Cancel")
          ?.click();

        const taskList = world.entities.get(worker, "taskList");
        expect(send).toHaveBeenCalledExactlyOnceWith({
          type: "taskAction",
          id: worker,
          action: { type: "remove", ids: [...taskList.tasks.keys()] },
        });
      });
    });

    it("offers to dismantle a site which needs materials, though not to work it", () => {
      const id = spawnSite();

      click({ domain: "entity", type: "site", id });

      expect(labels()).toEqual(["Dismantle"]);
    });

    it("offers only the details of a carpenter", () => {
      const id = world.entities.spawn({
        type: "carpenter",
        position: targetPos,
      });

      click({ domain: "entity", type: "carpenter", id });

      expect(labels()).toEqual(["Details"]);
    });
  });

  describe("while there is a target to pick", () => {
    let picked: Picking;

    beforeEach(() => {
      const id = createRobot(world, targetPos);
      picked = { type: "gather", entityId: id };
    });

    it("shows the picking HUD in place of the popover", () => {
      click(target);

      picking.setValue(picked);
      nextFrame();

      expect(popovers()).toHaveLength(0);
      expect(getElement("#alert").hidden).toBe(false);
    });

    it("hides the picking HUD once picking is given up", () => {
      picking.setValue(picked);
      nextFrame();

      picking.setValue(null);
      nextFrame();

      expect(getElement("#alert").hidden).toBe(true);
    });

    it("takes a click as picking, not as one which offers options", () => {
      addTestDialog();
      picking.setValue(picked);

      click(target, targetPos);
      nextFrame();

      expect(popovers()).toHaveLength(0);
      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: picked.entityId,
        action: {
          type: "add",
          tasks: [
            {
              type: "gather",
              target: {
                domain: "structure",
                regionId: target.regionId,
                subTileId: target.subTileId,
              },
            },
          ],
        },
      });
    });
  });

  it("dismisses an open popover when the click hit nothing", () => {
    click(target);
    expect(popovers()).toHaveLength(1);

    click(null);

    expect(popovers()).toHaveLength(0);
  });

  describe("a click on terrain", () => {
    const orePos: Pos = [5, 5];

    beforeEach(() => {
      world.terrain.add(
        regionPosToId(unsafeRegionPos([0, 0])),
        Array.from(
          { length: defaultWorldConfig.world.regionSideLength ** 2 },
          () => tileToId(groundTile)
        )
      );
      world.terrain.addTile(orePos, tileToId("iron_deposit"));
      camera.center = orePos;
    });

    const clickOre = () => {
      click(null, orePos);
    };

    it.each(deposits)(
      "offers to gather from %s, titled by its name",
      (deposit, title) => {
        world.terrain.addTile(orePos, tileToId(deposit));

        clickOre();

        expect(
          popover().querySelector(".click-popover-title")?.textContent
        ).toBe(title);
        expect(buttons().map(button => button.textContent)).toEqual(["Gather"]);
        expect(send).not.toHaveBeenCalled();
      }
    );

    it("orders the player to gather the clicked position on Gather, then closes", () => {
      clickOre();

      buttons()[0]?.click();
      nextFrame();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [{ type: "gather", target: { domain: "tile", pos: orePos } }],
        },
      });
      expect(popovers()).toHaveLength(0);
    });

    it("orders nothing before the server has said who the player is", () => {
      pointerDetails.setValue({
        target: null,
        worldPos: orePos,
        clicked: true,
      });
      run({ playerId: undefined });

      buttons()[0]?.click();

      expect(send).not.toHaveBeenCalled();
    });

    it("offers nothing while the mouse is only over the deposit", () => {
      nextFrame(orePos);

      expect(popovers()).toHaveLength(0);
    });

    it("stays where it was clicked while the mouse moves away", () => {
      clickOre();
      const { left, top } = popover().style;

      nextFrame(vector.add(orePos, [3, 3]));

      expect(popovers()).toHaveLength(1);
      expect(popover().style.left).toBe(left);
      expect(popover().style.top).toBe(top);
    });

    it("closes once the ground can no longer be mined", () => {
      clickOre();

      world.terrain.addTile(orePos, tileToId(groundTile));
      nextFrame();

      expect(popovers()).toHaveLength(0);
    });

    it("offers nothing on ground that cannot be mined", () => {
      world.terrain.addTile(orePos, tileToId(groundTile));

      clickOre();

      expect(popovers()).toHaveLength(0);
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe("a structure's select", () => {
    it("opens a popover of its options, titled by its label", () => {
      click(target);

      expect(popovers()).toHaveLength(1);
      expect(showPopover).toHaveBeenCalledOnce();
      expect(popover().querySelector(".click-popover-title")?.textContent).toBe(
        defaultClientConfig.localisation.structures[structure.type]
      );
      expect(buttons().map(button => button.textContent)).toEqual(["Gather"]);
    });

    it("puts the popover at the structure's position on screen", () => {
      click(target);

      // The camera is centred on the structure, so it is mid-canvas; the
      // popover hangs just below it.
      expect(popover().style.left).toBe(`${CANVAS_SIZE[0] / 2}px`);
      expect(popover().style.top).toBe(`${CANVAS_SIZE[1] / 2 + POPOVER_GAP}px`);
    });

    describe("placement", () => {
      it("is centred below the structure when there is room", () => {
        stubPopoverSize(40, 10);

        click(target);

        expect(popover().style.left).toBe(`${CANVAS_SIZE[0] / 2 - 20}px`);
        expect(popover().style.top).toBe(
          `${CANVAS_SIZE[1] / 2 + POPOVER_GAP}px`
        );
      });

      it("flips above the structure near the bottom of the canvas", () => {
        stubPopoverSize(40, 10);
        // Moves the structure down to y = 45, where 10px more does not fit.
        camera.center = vector.sub(targetPos, [0, 20]);

        click(target);

        expect(popover().style.top).toBe(`${45 - POPOVER_GAP - 10}px`);
      });

      it("stays inside the canvas at the right edge", () => {
        stubPopoverSize(40, 10);
        camera.center = vector.sub(targetPos, [45, 0]);

        click(target);

        expect(popover().style.left).toBe(`${CANVAS_SIZE[0] - 40}px`);
      });

      it("stays inside the canvas at the left edge", () => {
        stubPopoverSize(40, 10);
        camera.center = vector.add(targetPos, [45, 0]);

        click(target);

        expect(popover().style.left).toBe("0px");
      });
    });

    describe("visibility", () => {
      // At 8px per tile the structure is 16px tall, and its top is 15px above
      // its base (the point it stands on).
      beforeEach(() => {
        camera.zoom = 3;
      });

      it("stays up while its top is on the canvas, though its base is off it", () => {
        vi.mocked(getAtlas).mockReturnValue(atlas);
        stubPopoverSize(40, 10);
        // Base at y = 60, below the 50px canvas; top at y = 45, on it.
        camera.center = vector.sub(targetPos, [0, 35 / 8]);

        click(target);

        expect(popovers()).toHaveLength(1);
        // Kept inside the canvas, even though the base is not.
        expect(popover().style.top).toBe(`${CANVAS_SIZE[1] - 10}px`);
      });

      it("is dismissed once none of it is on the canvas", () => {
        vi.mocked(getAtlas).mockReturnValue(atlas);
        // Base at y = 80, top at y = 65.
        camera.center = vector.sub(targetPos, [0, 55 / 8]);

        click(target);

        expect(popovers()).toHaveLength(0);
      });

      it("goes by its base until the atlas has loaded", () => {
        camera.center = vector.sub(targetPos, [0, 35 / 8]);

        click(target);

        expect(popovers()).toHaveLength(0);
      });
    });

    it("orders the player to gather the structure on Gather, then closes", () => {
      click(target);

      buttons()[0]?.click();
      nextFrame();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          tasks: [
            {
              type: "gather",
              target: {
                domain: "structure",
                regionId: target.regionId,
                subTileId: target.subTileId,
              },
            },
          ],
        },
      });
      expect(popovers()).toHaveLength(0);
    });

    it("follows the structure as it moves on screen", () => {
      click(target);

      camera.center = vector.sub(targetPos, [5, 0]);
      nextFrame();

      expect(popover().style.left).toBe(`${CANVAS_SIZE[0] / 2 + 5}px`);
      expect(popovers()).toHaveLength(1);
      expect(showPopover).toHaveBeenCalledOnce();
    });

    it("dismisses for good when the structure moves off the screen", () => {
      click(target);

      camera.center = vector.add(targetPos, [1000, 0]);
      nextFrame();

      expect(popovers()).toHaveLength(0);

      camera.center = targetPos;
      nextFrame();

      expect(popovers()).toHaveLength(0);
    });

    it("dismisses when the structure no longer exists", () => {
      const [regionId, subTileId] = worldPosToRegionIds([-500, -500]);

      click({ ...target, regionId, subTileId });

      expect(popovers()).toHaveLength(0);
    });

    it("dismisses for good on a pointer press outside the popover", () => {
      click(target);

      document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      nextFrame();

      expect(popovers()).toHaveLength(0);
    });

    it("stays open on a pointer press inside the popover", () => {
      click(target);

      popover().dispatchEvent(new Event("pointerdown", { bubbles: true }));
      nextFrame();

      expect(popovers()).toHaveLength(1);
    });

    it("dismisses for good on Escape", () => {
      click(target);

      pressEscape();
      nextFrame();

      expect(popovers()).toHaveLength(0);
    });

    it("ignores other keys", () => {
      click(target);

      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { code: "KeyA", bubbles: true })
      );

      expect(popovers()).toHaveLength(1);
    });

    it("is replaced by the popover of a newly clicked target", () => {
      click(target);
      const first = popover();

      click({ ...target, type: otherStructure.type });

      expect(popovers()).toHaveLength(1);
      expect(popover()).not.toBe(first);
      expect(first.isConnected).toBe(false);
      expect(showPopover).toHaveBeenCalledTimes(2);
    });

    it("keeps one popover across later frames", () => {
      click(target);
      nextFrame();
      nextFrame();

      expect(popovers()).toHaveLength(1);
      expect(showPopover).toHaveBeenCalledOnce();
    });
  });
});
