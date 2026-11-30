import {
  allEntityTypes,
  createPile,
  createPlayer,
  createRobot,
  REGION_SIDE_LENGTH,
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  World,
  worldPosToRegionIds,
  type ClientMessage,
  type EntityId,
  type StructureData,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement, toElement } from "niall-utils/ui";
import { Vector } from "vectyped";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import type { ClientSystem } from "../../system.ts";
import {
  INITIAL_POINTER_DETAILS,
  type ClickableTarget,
} from "../../ui/clickable.ts";
import { addTestDialog } from "../../ui/dialog-test-utils.ts";
import type { Dialog } from "../../ui/dialog.ts";
import { Keyboard } from "../../ui/keyboard.ts";
import { Mouse } from "../../ui/mouse.ts";
import { tileTitles, type Picking } from "../../ui/picking.ts";
import { createStateful } from "../../ui/types.ts";
import { getAtlas, type Atlas, type AtlasSprite } from "../atlas.ts";
import { footPosOf, renderHUD } from "./render-hud.ts";

vi.mock("../atlas.ts", () => ({ getAtlas: vi.fn() }));

type StructureTarget = Extract<ClickableTarget, { domain: "structure" }>;

const CANVAS_SIZE = [100, 50] as const;

/** The space between a structure and its popover; matches `render-hud.ts`. */
const POPOVER_GAP = 8;

// The structure the popovers are about, and another of a different type.
const structure: StructureData = { type: "tree", data: true };
const otherStructure: StructureData = { type: "cactus", data: true };

/** An entity type which offers no options when clicked. */
const entityType =
  allEntityTypes.find(type => type !== "robot" && type !== "pile") ??
  raise(new Error("Every entity type offers options"));

/** The tiles which can be gathered from, and what each is titled. */
const deposits = [
  ["iron_deposit", "Iron Deposit"],
  ["copper_deposit", "Copper Deposit"],
  ["stone", "Stone"],
] as const;
/** Ground a pile can go on, but which can't be gathered from. */
const groundTile =
  tiles.find(
    tile => tile !== "water" && deposits.every(([deposit]) => deposit !== tile)
  ) ?? raise(new Error("Every tile can be gathered from, or is water"));

/** The structure is two tiles tall and rests on its 30th pixel row (of 32). */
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
  sheet: { width: 16, height: 32 } as ImageBitmap,
  sprites: new Map([[structure.type, structureSprite]]),
};

// Where structures stand is covered by the popover placement tests below.
describe("footPosOf", () => {
  it("is an entity's position", () => {
    const world = new World();
    const position = Vector.create(3, 4);
    const id = createPlayer(world, position);

    expect(
      footPosOf(world, { domain: "entity", type: entityType, id })
    ).toEqual(position);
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
  const log = vi.spyOn(console, "log");
  const pointerDetails = createStateful(INITIAL_POINTER_DETAILS);
  const sizeSpies: { mockRestore: () => void }[] = [];

  let world: World;
  let camera: { center: Vector<2>; zoom: number };
  let target: StructureTarget;
  let targetPos: Vector<2>;

  beforeAll(() => {
    // jsdom has no Popover API.
    Object.defineProperty(HTMLElement.prototype, "showPopover", {
      value: showPopover,
      configurable: true,
    });
  });

  beforeEach(() => {
    document.body.replaceChildren();
    showPopover.mockReset();
    send.mockReset();
    vi.mocked(getAtlas).mockReset();
    log.mockReset();
    log.mockImplementation(() => undefined);

    world = new World();
    world.structures.addStructureAt(30, 40, structure);
    const [regionId, subRegionId] = worldPosToRegionIds(30, 40);
    target = {
      domain: "structure",
      type: structure.type,
      regionId,
      subRegionId,
    };
    targetPos = Vector.create(
      ...(world.structures.optGetStructure(regionId, subRegionId)?.worldPos ??
        raise(new Error("Structure was not added")))
    );

    // Centred on the structure, so it is in the middle of the canvas.
    camera = { center: targetPos.copy(), zoom: 0 };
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

  const run = (args: Partial<Parameters<ClientSystem>[0]> = {}) => {
    const system: ClientSystem = renderHUD;
    system({
      playerId,
      world,
      canvas,
      ctx: canvas.getContext("2d") ?? raise(new Error("No 2d context")),
      camera,
      time: { now: 1, start: 0, lastFrame: 0.99, delta: 0.01 },
      dt: 0.01,
      mouse: new Mouse(canvas),
      keyboard: new Keyboard(),
      pointerDetails,
      dialog,
      picking,
      send,
      ...args,
    });
  };

  /** jsdom does no layout, so every element is 0x0 unless told otherwise. */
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
    document.body.querySelectorAll<HTMLElement>(".click-popover");
  const popover = () => popovers()[0] ?? raise(new Error("No popover shown"));
  const buttons = () => [...popover().querySelectorAll("button")];

  /** A frame in which `clicked` was clicked. */
  const click = (
    clicked: ClickableTarget | null,
    worldPos = Vector.zero(2)
  ) => {
    pointerDetails.setValue({ target: clicked, worldPos, clicked: true });
    run();
  };
  /** A frame without a click, with the mouse over `worldPos`. */
  const nextFrame = (worldPos = Vector.zero(2)) => {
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

  it("does nothing before the pointer is known", () => {
    run();

    expect(popovers()).toHaveLength(0);
    expect(log).not.toHaveBeenCalled();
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

  it("runs an entity's callback once, straight away", () => {
    const id = unsafeEntityId(42);

    click({ domain: "entity", type: entityType, id });
    nextFrame();

    expect(log).toHaveBeenCalledExactlyOnceWith(entityType, id);
    expect(popovers()).toHaveLength(0);
  });

  describe("a click on a robot", () => {
    let id: EntityId;

    beforeEach(() => {
      id = createRobot(world, targetPos.copy());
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
      expect(log).not.toHaveBeenCalled();
    });

    it("orders the player to gather it on Pick up, then closes", () => {
      choose("Pick up");

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "addTasks",
        id: playerId,
        tasks: [{ type: "gatherEntity", id, endsAt: undefined }],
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

  it("offers only to pick a clicked pile up, ordering the player to", () => {
    const id = createPile(world, targetPos.copy());

    click({ domain: "entity", type: "pile", id });

    expect(buttons().map(button => button.textContent)).toEqual(["Pick up"]);
    buttons()[0]?.click();
    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "addTasks",
      id: playerId,
      tasks: [{ type: "gatherEntity", id, endsAt: undefined }],
    });
    expect(popovers()).toHaveLength(0);
  });

  describe("while there is a target to pick", () => {
    let picked: Picking;

    beforeEach(() => {
      const id = createRobot(world, targetPos.copy());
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
        type: "addTasks",
        id: picked.entityId,
        tasks: [
          {
            type: "gatherStructure",
            regionId: target.regionId,
            subRegionId: target.subRegionId,
            endsAt: undefined,
          },
        ],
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
    const orePos = Vector.create(5, 5);

    beforeEach(() => {
      world.terrain.add(
        regionPosToId(0, 0),
        Array.from({ length: REGION_SIDE_LENGTH ** 2 }, () =>
          tileToId(groundTile)
        )
      );
      world.terrain.addTile(5, 5, tileToId("iron_deposit"));
      camera.center = orePos.copy();
    });

    const clickOre = () => {
      click(null, orePos);
    };
    const title = () =>
      popover().querySelector(".click-popover-title")?.textContent;
    const offered = () => buttons().map(button => button.textContent);

    it.each(deposits)(
      "offers to gather from %s or put a pile on it, titled by its name",
      (deposit, name) => {
        world.terrain.addTile(5, 5, tileToId(deposit));

        clickOre();

        expect(title()).toBe(name);
        expect(offered()).toEqual(["Gather", "Place pile"]);
        expect(send).not.toHaveBeenCalled();
      }
    );

    it("offers only a pile on ground that cannot be gathered from", () => {
      world.terrain.addTile(5, 5, tileToId(groundTile));

      clickOre();

      expect(title()).toBe(tileTitles[groundTile]);
      expect(offered()).toEqual(["Place pile"]);
    });

    it("orders the player to put a pile on the clicked tile, then closes", () => {
      click(null, orePos.copy().add(0.75));

      buttons()
        .find(button => button.textContent === "Place pile")
        ?.click();
      nextFrame();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "addTasks",
        id: playerId,
        tasks: [{ type: "placePile", target: orePos }],
      });
      expect(popovers()).toHaveLength(0);
    });

    it("stops offering a pile once the tile has one", () => {
      clickOre();

      createPile(world, orePos.copy());
      nextFrame();

      expect(popovers()).toHaveLength(1);
      expect(offered()).toEqual(["Gather"]);
    });

    it("orders the player to gather the clicked position on Gather, then closes", () => {
      clickOre();

      buttons()[0]?.click();
      nextFrame();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "addTasks",
        id: playerId,
        tasks: [{ type: "gatherTile", target: orePos, endsAt: undefined }],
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

      nextFrame(orePos.copy().add([3, 3]));

      expect(popovers()).toHaveLength(1);
      expect(popover().style.left).toBe(left);
      expect(popover().style.top).toBe(top);
    });

    it("closes once there is nothing left to offer", () => {
      world.terrain.addTile(5, 5, tileToId(groundTile));
      clickOre();

      createPile(world, orePos.copy());
      nextFrame();

      expect(popovers()).toHaveLength(0);
    });

    it("offers nothing on water", () => {
      world.terrain.addTile(5, 5, tileToId("water"));

      clickOre();

      expect(popovers()).toHaveLength(0);
      expect(send).not.toHaveBeenCalled();
    });

    it("offers nothing on terrain which isn't loaded", () => {
      click(null, Vector.create(-500, -500));

      expect(popovers()).toHaveLength(0);
    });
  });

  describe("a structure's select", () => {
    it("opens a popover of its options, titled by its type", () => {
      click(target);

      expect(popovers()).toHaveLength(1);
      expect(showPopover).toHaveBeenCalledOnce();
      expect(popover().querySelector(".click-popover-title")?.textContent).toBe(
        structure.type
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
        camera.center = targetPos.copy().sub([0, 20]);

        click(target);

        expect(popover().style.top).toBe(`${45 - POPOVER_GAP - 10}px`);
      });

      it("stays inside the canvas at the right edge", () => {
        stubPopoverSize(40, 10);
        camera.center = targetPos.copy().sub([45, 0]);

        click(target);

        expect(popover().style.left).toBe(`${CANVAS_SIZE[0] - 40}px`);
      });

      it("stays inside the canvas at the left edge", () => {
        stubPopoverSize(40, 10);
        camera.center = targetPos.copy().add([45, 0]);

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
        camera.center = targetPos.copy().sub([0, 35 / 8]);

        click(target);

        expect(popovers()).toHaveLength(1);
        // Kept inside the canvas, even though the base is not.
        expect(popover().style.top).toBe(`${CANVAS_SIZE[1] - 10}px`);
      });

      it("is dismissed once none of it is on the canvas", () => {
        vi.mocked(getAtlas).mockReturnValue(atlas);
        // Base at y = 80, top at y = 65.
        camera.center = targetPos.copy().sub([0, 55 / 8]);

        click(target);

        expect(popovers()).toHaveLength(0);
      });

      it("goes by its base until the atlas has loaded", () => {
        camera.center = targetPos.copy().sub([0, 35 / 8]);

        click(target);

        expect(popovers()).toHaveLength(0);
      });
    });

    it("orders the player to gather the structure on Gather, then closes", () => {
      click(target);

      buttons()[0]?.click();
      nextFrame();

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "addTasks",
        id: playerId,
        tasks: [
          {
            type: "gatherStructure",
            regionId: target.regionId,
            subRegionId: target.subRegionId,
            endsAt: undefined,
          },
        ],
      });
      expect(popovers()).toHaveLength(0);
    });

    it("follows the structure as it moves on screen", () => {
      click(target);

      camera.center = targetPos.copy().sub([5, 0]);
      nextFrame();

      expect(popover().style.left).toBe(`${CANVAS_SIZE[0] / 2 + 5}px`);
      expect(popovers()).toHaveLength(1);
      expect(showPopover).toHaveBeenCalledOnce();
    });

    it("dismisses for good when the structure moves off the screen", () => {
      click(target);

      camera.center = targetPos.copy().add([1000, 0]);
      nextFrame();

      expect(popovers()).toHaveLength(0);

      camera.center = targetPos.copy();
      nextFrame();

      expect(popovers()).toHaveLength(0);
    });

    it("dismisses when the structure no longer exists", () => {
      const [regionId, subRegionId] = worldPosToRegionIds(-500, -500);

      click({ ...target, regionId, subRegionId });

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
