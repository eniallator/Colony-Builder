import {
  buildingTiers,
  conduitTypes,
  createItem,
  createPile,
  createPlayer,
  createRobot,
  createSite,
  defaultWorldConfig,
  FACINGS,
  getRecipe,
  itemTypes,
  plantTypes,
  unsafeTilePos,
  World,
  worldPosToRegionIds,
  type EntityId,
  type Inventory,
  type Pos,
  type Process,
  type StructureData,
  type Task,
} from "@colony-builder/shared";
import { findRecipeId, testCharacter } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getClientConfig } from "../../../config/index.ts";
import { INITIAL_POINTER_DETAILS } from "../../../input/clickable.ts";
import type { ClientSystemContext } from "../../../system.ts";
import { getAtlas } from "../../atlas.ts";
import { lookAtlas } from "../../sprites/character-sprites.ts";
import { PILE_SPRITE } from "../../sprites/pile-sprites.ts";
import { portSpriteName, portSpriteNames } from "../../sprites/port-sprites.ts";
import { variantIndex } from "../../sprites/sprite.ts";
import {
  conduitSpriteName,
  pumpSpriteName,
} from "../../sprites/structure-sprites.ts";
import { renderAboveGround } from "./render-above-ground.ts";
import {
  atlasOf,
  createFakeContext,
  createSystemArgs,
  drawnColumns,
  FakePattern,
  spriteOf,
  TILE_SIZE,
  type FakeContext,
} from "#test/render";

vi.mock("../../atlas.ts", () => ({ getAtlas: vi.fn() }));
// How a look is composed is not under test here, only whose is asked for.
vi.mock("../../sprites/character-sprites.ts", () => ({ lookAtlas: vi.fn() }));
// Which chunks fill first is not under test here, only how many are drawn.
vi.mock(import("../../sprites/fill-order.ts"), async importOriginal => ({
  ...(await importOriginal()),
  spriteFillOrder: Object.assign(
    () =>
      Array.from({ length: 64 }, (_, i): [number, number] => [
        i % 8,
        Math.floor(i / 8),
      ]),
    { cache: new Map() }
  ),
}));

const structure: StructureData = { type: "tree" };
const otherStructure: StructureData = { type: "cactus" };
const [itemType] = itemTypes;
const [facing] = FACINGS;

// The sprite's pixels are scaled by this: 16px per tile is the art's own size.
const ZOOM = 4;
const PX_PER_TILE = 2 ** ZOOM;
// How far a belt lifts what rides it, in art pixels. Only belts facing `facing` lift.
const RAISE = 4;
// How far a pile's slab lifts what it is making, in art pixels.
const PILE_RAISE = 5;

const entitySprites = ["player", "robot"].flatMap(type =>
  FACINGS.flatMap(dir => [
    `${type}_${dir}`,
    `${type}_gather_${dir}`,
    `${type}_process_${dir}`,
  ])
);
// Every sprite the systems may draw. Each gets two frames, in two columns of
// the sheet, so what was drawn can be read back from the cell it was cut from.
const spriteNames = [
  "shadow",
  "shadow_small",
  structure.type,
  otherStructure.type,
  ...conduitTypes.flatMap(type =>
    FACINGS.map(dir => conduitSpriteName(type, dir))
  ),
  ...entitySprites,
  ...FACINGS.map(pumpSpriteName),
  ...itemTypes.map(tpe => `item_${tpe}`),
  PILE_SPRITE,
  `carpenter_${buildingTiers[0]}`,
  ...portSpriteNames,
];
const CARPENTER_SPRITE = `carpenter_${buildingTiers[0]}`;
const FRAMES = 2;

const [across, down] = defaultWorldConfig.entities.bounds.carpenter;

const atlas = atlasOf(
  Object.fromEntries(
    spriteNames.map((name, i) => [
      name,
      spriteOf({
        mode:
          name === structure.type || name === otherStructure.type
            ? "variants"
            : "frames",
        cells: Array.from({ length: FRAMES }, (_, frame) => [
          i * FRAMES + frame,
          0,
        ]),
        frames: Array.from({ length: FRAMES }, () => ({}) as ImageBitmap),
        frameSec: 1,
        // Structures are two tiles tall, like trees.
        ...(name === structure.type || name === otherStructure.type
          ? { ground: 2 * TILE_SIZE, rows: 2 }
          : {}),
        ...(name === conduitSpriteName("conveyor", facing)
          ? { raise: RAISE }
          : {}),
        ...(name === PILE_SPRITE ? { raise: PILE_RAISE } : {}),
        // A building's art covers its tiles.
        ...(name === `carpenter_${buildingTiers[0]}`
          ? { ground: down * TILE_SIZE, rows: down, cols: across }
          : {}),
        ...(portSpriteNames.includes(name) || name === pumpSpriteName(facing)
          ? { ground: TILE_SIZE }
          : {}),
      }),
    ])
  )
);

// What each drawn cell was: its sprite's name, and which of its frames.
const drawn = (context: FakeContext["context"]) =>
  drawnColumns(context).map(column => ({
    name: spriteNames[Math.floor(column / FRAMES)],
    frame: column % FRAMES,
  }));
const drawnNames = (context: FakeContext["context"]) =>
  drawn(context).map(({ name }) => name);

const structureAt = (
  world: World,
  at: Pos,
  data: StructureData = structure
) => {
  world.structures.addStructureAt(at, data);
  const [regionId, subTileId] = worldPosToRegionIds(at);
  const worldPos =
    world.structures.optGetStructure(regionId, subTileId)?.worldPos ??
    raise(new Error("Structure was not added"));
  return { regionId, subTileId, pos: worldPos };
};

const conduitData = {
  facing,
  length: defaultWorldConfig.world.regionSideLength,
} as const;

describe("renderAboveGround", () => {
  beforeEach(() => {
    vi.mocked(getAtlas).mockReset();
    vi.mocked(getAtlas).mockReturnValue(atlas);
  });

  beforeEach(() => {
    vi.mocked(lookAtlas).mockReset().mockReturnValue(atlas);
  });

  describe("buildings", () => {
    const here: Pos = [10, 10];

    const withSite = () => {
      const world = new World();
      const id = createSite(world, here, { type: "carpenter" }, { items: {} });
      return { world, id };
    };
    // A finished carpenter, with no ports until given some.
    const withCarpenter = () => {
      const world = new World();
      const id = world.entities.spawn({
        type: "carpenter",
        position: here,
        bounds: defaultWorldConfig.entities.bounds.carpenter,
      });
      return { world, id };
    };

    // The size on screen of the first thing drawn.
    const sizeDrawn = (context: FakeContext["context"]) =>
      context.drawImage.mock.calls[0]?.slice(7);

    it("draws a site as what it will be, over the whole of its tiles", () => {
      const { world } = withSite();

      const { context } = run(world, here);

      // Each is drawn faint, so it may be drawn more than once.
      expect([...new Set(drawnNames(context))]).toEqual([CARPENTER_SPRITE]);
      expect(sizeDrawn(context)).toEqual([
        across * PX_PER_TILE,
        down * PX_PER_TILE,
      ]);
    });

    describe("making something", () => {
      const recipe = findRecipeId();
      const outputName = `item_${getRecipe(recipe).outputs[0]?.type}`;
      const CHUNKS = (TILE_SIZE / 2) ** 2;

      const making = (process: Process) => {
        const { world, id } = withCarpenter();
        world.entities.add(id, "process", process);
        return { world, id };
      };

      it("shows the output on its middle tile, before any work", () => {
        const { world } = making({ type: "queued", recipe });

        const { context } = run(world, here);

        expect(drawnNames(context)).toEqual([CARPENTER_SPRITE, outputName]);
        expect(context.drawImage.mock.calls[1]?.slice(5)).toEqual([
          middleX - PX_PER_TILE / 2,
          middleY - PX_PER_TILE / 2,
          PX_PER_TILE,
          PX_PER_TILE,
        ]);
      });

      it("fills the output in as the work is done", () => {
        const { world } = making({ type: "crafting", recipe, progress: 1 });

        const { context } = run(world, here);

        // The building, the faint whole item, then every filled chunk.
        expect(context.drawImage).toHaveBeenCalledTimes(2 + CHUNKS);
      });

      it("shows nothing for work which makes no item", () => {
        const { recipe: construction } =
          defaultWorldConfig.processing.construction.carpenter ??
          raise(new Error("A carpenter can't be built"));
        const { world } = making({ type: "queued", recipe: construction });

        const { context } = run(world, here);

        expect(drawnNames(context)).toEqual([CARPENTER_SPRITE]);
      });

      it("shows nothing on a site, which isn't making anything yet", () => {
        const { world, id } = withSite();
        world.entities.add(id, "process", { type: "queued", recipe });

        const { context } = run(world, here);

        expect([...new Set(drawnNames(context))]).toEqual([CARPENTER_SPRITE]);
      });
    });

    it("fills a site in as it is worked", () => {
      const { world, id } = withSite();
      const draws = () => run(world, here).context.drawImage.mock.calls.length;
      const before = draws();
      const process = world.entities.get(id, "process");
      if (process.type === "queued") {
        world.entities.add(id, "process", {
          type: "crafting",
          recipe: process.recipe,
          progress: 0.5,
        });
      }

      expect(draws()).toBeGreaterThan(before);
    });

    describe("being taken apart", () => {
      const { recipe: building } =
        defaultWorldConfig.processing.construction.carpenter ??
        raise(new Error("A carpenter can't be built"));

      // How much is drawn of `id` once it is `progress` dismantled.
      const drawsWhen = (
        world: World,
        id: EntityId,
        previous: Extract<Process, { type: "dismantling" }>["previous"],
        progress: number
      ) => {
        world.entities.add(id, "process", {
          type: "dismantling",
          progress,
          previous,
        });
        return run(world, here).context.drawImage.mock.calls.length;
      };

      it("empties a building back to its ghost", () => {
        const { world, id } = withCarpenter();

        expect(drawsWhen(world, id, { type: "idle" }, 0.5)).toBeGreaterThan(
          drawsWhen(world, id, { type: "idle" }, 1)
        );
      });

      it("empties a site back to its ghost as the dismantling goes on", () => {
        const { world, id } = withSite();
        const previous = { type: "queued", recipe: building } as const;

        expect(drawsWhen(world, id, previous, 0.5)).toBeGreaterThan(
          drawsWhen(world, id, previous, 1)
        );
      });
    });

    it("draws a building with no ports as itself alone", () => {
      const { world } = withCarpenter();

      const { context } = run(world, here);

      expect(drawnNames(context)).toEqual([CARPENTER_SPRITE]);
    });

    it("draws each port of a building, over the tile it is on", () => {
      const { world, id } = withCarpenter();
      world.entities.add(id, "ports", {
        inputs: [{ tile: [0, 0], side: "left" }],
        output: { tile: [1, 0], side: "right" },
      });

      const { context } = run(world, here);

      expect(drawnNames(context)).toEqual([
        CARPENTER_SPRITE,
        portSpriteName(buildingTiers[0], "input", "right"),
        portSpriteName(buildingTiers[0], "output", "right"),
      ]);
    });

    it.each([withSite, withCarpenter])("draws a flat square zoomed out", of => {
      const { world } = of();

      const { context } = run(world, here, {
        camera: { center: here, zoom: 2 },
      });

      // One square, with no ports over it.
      expect(context.fillRect).toHaveBeenCalledOnce();
      const [, , width, height] = context.fillRect.mock.calls[0] ?? [];
      expect([width, height]).toEqual([across * 2 ** 2, down * 2 ** 2]);
    });
  });

  describe("sown plants", () => {
    const here: Pos = [10.5, 10.5];
    const { sproutSize, grownSize } = defaultWorldConfig.structures.growth.tree;

    // How wide the plant itself is drawn, over its shadow.
    const widthDrawn = (growthEndsAt: number) => {
      const world = new World();
      world.structures.addStructureAt(here, {
        type: "tree",
        data: { growthEndsAt },
      });
      return run(world, here).context.drawImage.mock.calls.at(-1)?.[7];
    };

    it.each([
      ["just sown", 1e9, sproutSize],
      ["grown", 0, grownSize],
    ])("draws one which is %s at its size", (_name, growthEndsAt, size) => {
      expect(widthDrawn(growthEndsAt)).toBeCloseTo(PX_PER_TILE * size);
    });
  });

  describe("a farm", () => {
    const here: Pos = [10, 10];
    const [plant] = plantTypes;

    it("shows what its plant gives in its bay", () => {
      const world = new World();
      world.entities.spawn({
        type: "farm",
        position: here,
        bounds: defaultWorldConfig.entities.bounds.farm,
        process: { type: "farming", plant, progress: 0 },
      });

      const { context } = run(world, here);

      expect(drawnNames(context)).toEqual([
        `item_${defaultWorldConfig.drops.structures[plant]?.[0]?.type}`,
      ]);
    });
  });

  // Runs the system on `world`, with the camera centred on `centre`.
  const run = (
    world: World,
    centre: Pos,
    { click, ...overrides }: Partial<ClientSystemContext> & { click?: Pos } = {}
  ) => {
    const fake = createFakeContext();
    const args = createSystemArgs({
      world,
      ctx: fake.ctx,
      camera: { center: centre, zoom: ZOOM },
      ...overrides,
    });
    if (click != null) {
      args.canvas.dispatchEvent(
        new MouseEvent("mousedown", { clientX: click[0], clientY: click[1] })
      );
    }
    renderAboveGround(args);
    return { ...fake, args };
  };

  const here: Pos = [5, 5];
  // The middle of the canvas: where whatever the camera is centred on stands.
  const [middleX, middleY] = [50, 25];

  it("draws nothing until the atlas has loaded", () => {
    vi.mocked(getAtlas).mockReturnValue(undefined);
    const world = new World();
    createPlayer(world, here);

    const { context, painted, args } = run(world, here, { click: [50, 25] });

    expect(context.drawImage).not.toHaveBeenCalled();
    expect(painted).toEqual([]);
    expect(args.pointerDetails.value).toBe(INITIAL_POINTER_DETAILS);
  });

  describe("structures", () => {
    it("stands a structure on its shadow, with its ground line on its position", () => {
      const world = new World();
      const { pos } = structureAt(world, [30, 40]);

      const { context } = run(world, pos);

      expect(drawnNames(context)).toEqual(["shadow_small", structure.type]);
      // Its position is the middle of the canvas, and its ground line (the
      // bottom of its two tiles) rests there.
      expect(context.drawImage.mock.calls[1]?.slice(5)).toEqual([
        middleX - PX_PER_TILE / 2,
        middleY - 2 * PX_PER_TILE,
        PX_PER_TILE,
        2 * PX_PER_TILE,
      ]);
    });

    it("does not smooth art drawn at its own size", () => {
      const world = new World();
      const { pos } = structureAt(world, [30, 40]);

      const { context } = run(world, pos);

      expect(context.imageSmoothingEnabled).toBe(false);
    });

    it("smooths art that is shrunk", () => {
      const world = new World();
      const { pos } = structureAt(world, [30, 40]);

      const { context } = run(world, pos, {
        camera: { center: pos, zoom: ZOOM - 1 },
      });

      expect(context.imageSmoothingEnabled).toBe(true);
    });

    it("gives each structure the look its tile picks", () => {
      const standingAt: Pos[] = [
        [30, 40],
        [7, 9],
        [100, 3],
      ];

      for (const at of standingAt) {
        const world = new World();
        const { pos } = structureAt(world, at);

        const { context } = run(world, pos);

        const [, sprite] = drawn(context);
        expect(sprite?.frame).toBe(variantIndex(vector.floor(pos), FRAMES));
      }
    });

    it.each(conduitTypes)("lays a %s flat, with no shadow", type => {
      const world = new World();
      const { pos } = structureAt(world, [30, 40], {
        type,
        data: conduitData,
      });

      const { context, painted } = run(world, pos);

      expect(context.drawImage).not.toHaveBeenCalled();
      expect(painted).toHaveLength(1);
      expect(painted[0]?.style).toBeInstanceOf(FakePattern);
    });

    it("draws a pump the way it faces over its tile, to be clicked", () => {
      const world = new World();
      const { regionId, subTileId, pos } = structureAt(world, [30, 40], {
        type: "pump",
        data: { facing },
      });

      const { context, args } = run(world, pos, {
        click: [middleX, middleY],
      });

      expect(drawnNames(context)).toEqual([pumpSpriteName(facing)]);
      expect(context.drawImage.mock.calls[0]?.slice(5)).toEqual([
        middleX - PX_PER_TILE / 2,
        middleY - PX_PER_TILE / 2,
        PX_PER_TILE,
        PX_PER_TILE,
      ]);
      expect(args.pointerDetails.value.target).toEqual({
        domain: "structure",
        type: "pump",
        regionId,
        subTileId,
      });
    });

    it("draws what is further up the screen first", () => {
      const world = new World();
      // Added front first, so only the sorting can put the back one first.
      const front = structureAt(world, [30, 41], otherStructure);
      structureAt(world, [30, 40]);

      const { context } = run(world, front.pos);

      expect(drawnNames(context)).toEqual([
        "shadow_small",
        structure.type,
        "shadow_small",
        otherStructure.type,
      ]);
    });

    it.each(conduitTypes)("draws a %s before what stands on it", type => {
      const world = new World();
      const { pos } = structureAt(world, [30, 40], {
        type,
        data: conduitData,
      });
      createRobot(world, pos);

      const { context } = run(world, pos);

      const [conduitOrder] = context.fillRect.mock.invocationCallOrder;
      const [robotOrder] = context.drawImage.mock.invocationCallOrder;
      expect(conduitOrder).toBeLessThan(robotOrder ?? 0);
    });
  });

  describe("players and robots", () => {
    it.each(["player", "robot"] as const)(
      "stands a new %s facing down",
      type => {
        const world = new World();
        (type === "player" ? createPlayer : createRobot)(world, here);

        const { context } = run(world, here);

        const [shadow, sprite] = drawn(context);
        expect(shadow).toEqual({ name: "shadow", frame: 0 });
        expect(sprite).toEqual({ name: `${type}_down`, frame: 0 });
      }
    );

    it.each(FACINGS)("draws a player facing %s", dir => {
      const world = new World();
      const id = createPlayer(world, here);
      world.entities.add(id, "facing", dir);

      const { context } = run(world, here);

      expect(drawn(context)[1]).toEqual({ name: `player_${dir}`, frame: 0 });
    });

    it("animates a walking player, facing the way it says", () => {
      const world = new World();
      const id = createPlayer(world, here);
      world.entities.add(id, "facing", "left");
      // Where it is going doesn't turn it.
      world.entities.add(id, "destination", vector.add(here, [3, 0]));

      const { context } = run(world, here);

      expect(drawn(context)[1]).toEqual({ name: "player_left", frame: 1 });
    });

    it("draws a player with no facing as facing down", () => {
      const world = new World();
      const id = createPlayer(world, here);
      world.entities.delete(id, "facing");

      const { context } = run(world, here);

      expect(drawn(context)[1]).toEqual({ name: "player_down", frame: 0 });
    });

    it("draws a player from the atlas of the look they chose", () => {
      const world = new World();
      const id = createPlayer(world, here);
      world.entities.add(id, "appearance", testCharacter.appearance);

      run(world, here);

      expect(lookAtlas).toHaveBeenCalledWith(atlas, testCharacter.appearance);
    });

    it("gives a player with no look the configured one", () => {
      const world = new World();
      createPlayer(world, here);

      run(world, here);

      expect(lookAtlas).toHaveBeenCalledWith(
        atlas,
        getClientConfig().character.appearance
      );
    });

    it("draws a robot from the atlas as it is", () => {
      const world = new World();
      createRobot(world, here);

      run(world, here);

      expect(lookAtlas).not.toHaveBeenCalled();
    });

    describe("gathering", () => {
      const target = here;
      const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
      const spriteOfTask = (task: Task | undefined) => {
        const world = new World();
        const id = createRobot(world, here, task ? [task] : []);

        const { context } = run(world, here);
        return { name: drawn(context)[1], id };
      };

      it("swings its tool while gathering a tile", () => {
        const { name } = spriteOfTask({
          type: "gather",
          target: { domain: "tile", pos: unsafeTilePos(target) },
          endsAt: 1,
        });

        expect(name).toEqual({ name: "robot_gather_down", frame: 1 });
      });

      it("swings its tool while gathering a structure", () => {
        const { name } = spriteOfTask({
          type: "gather",
          target: { domain: "structure", regionId, subTileId },
          endsAt: 1,
        });

        expect(name).toEqual({ name: "robot_gather_down", frame: 1 });
      });

      it("works the process of a processor in reach, which is under way", () => {
        const world = new World();
        const processor = createPile(world, here);
        const recipe = findRecipeId();
        world.entities.add(processor, "process", {
          type: "crafting",
          recipe,
          progress: 0.5,
        });
        const at = world.entities.get(processor, "position");
        createRobot(world, at, [{ type: "workProcess", processor }]);

        const { context } = run(world, at);

        expect(drawn(context)).toContainEqual({
          name: "robot_process_down",
          frame: 1,
        });
      });

      it("does not work a process which is not under way", () => {
        const world = new World();
        const processor = createPile(world, here);
        const at = world.entities.get(processor, "position");
        createRobot(world, at, [{ type: "workProcess", processor }]);

        const { context } = run(world, at);

        expect(drawn(context)).not.toContainEqual(
          expect.objectContaining({ name: "robot_process_down" })
        );
      });

      it("does not swing before the gather has started", () => {
        const { name } = spriteOfTask({
          type: "gather",
          target: { domain: "tile", pos: unsafeTilePos(target) },
          endsAt: undefined,
        });

        expect(name).toEqual({ name: "robot_down", frame: 0 });
      });

      it("does not swing while doing anything else", () => {
        const { name } = spriteOfTask({
          type: "dropInventory",
          target: target,
        });

        expect(name).toEqual({ name: "robot_down", frame: 0 });
      });

      it("does not swing with no task", () => {
        expect(spriteOfTask(undefined).name).toEqual({
          name: "robot_down",
          frame: 0,
        });
      });

      it("does not swing without a task list", () => {
        const world = new World();
        const id = createRobot(world, here);
        world.entities.delete(id, "taskList");

        const { context } = run(world, here);

        expect(drawn(context)[1]).toEqual({ name: "robot_down", frame: 0 });
      });
    });

    it("draws what is further up the screen first", () => {
      const world = new World();
      createPlayer(world, vector.add(here, [0, 2]));
      createRobot(world, here);

      const { context } = run(world, here);

      expect(drawnNames(context)).toEqual([
        "shadow",
        "robot_down",
        "shadow",
        "player_down",
      ]);
    });

    it("throws for an entity type it does not know", () => {
      const world = new World();
      const id = createRobot(world, here);
      // @ts-expect-error the type is not one of the game's entity types
      world.entities.add(id, "type", "unknown");

      expect(() => run(world, here)).toThrow("Value not exhausted");
    });
  });

  describe("dropped items", () => {
    const item = { type: itemType, count: 1 } as const;
    const size = defaultWorldConfig.entities.bounds.item[0] * PX_PER_TILE;

    it("draws what the item holds, small, on its own shadow", () => {
      const world = new World();
      createItem(world, item, here);

      const { context } = run(world, here);

      expect(drawnNames(context)).toEqual(["shadow_small", `item_${itemType}`]);
      expect(context.drawImage.mock.calls[1]?.slice(5)).toEqual([
        middleX - size / 2,
        middleY - size,
        size,
        size,
      ]);
    });

    it("draws what is held, past an emptied slot", () => {
      const world = new World();
      const heldType =
        itemTypes.find(tpe => tpe !== itemType) ??
        raise(new Error("There is only one item"));
      const id = createItem(world, item, here);
      world.entities.add(id, "inventory", {
        items: { [itemType]: undefined, [heldType]: { count: 1 } },
      });

      const { context } = run(world, here);

      expect(drawnNames(context)).toEqual(["shadow_small", `item_${heldType}`]);
    });

    it("draws nothing for an item that holds nothing", () => {
      const world = new World();
      const id = createItem(world, item, here);
      world.entities.add(id, "inventory", { items: {} });

      const { context } = run(world, here);

      expect(context.drawImage).not.toHaveBeenCalled();
    });

    it("draws nothing for an item with no inventory", () => {
      const world = new World();
      const id = createItem(world, item, here);
      world.entities.delete(id, "inventory");

      const { context } = run(world, here);

      expect(context.drawImage).not.toHaveBeenCalled();
    });

    describe("on a belt", () => {
      const itemY = (belt: StructureData | undefined) => {
        const world = new World();
        const { pos } = structureAt(world, [30, 40], belt ?? structure);
        createItem(world, item, pos);

        const { context } = run(world, pos);

        const call = context.drawImage.mock.calls.at(-1);
        return call?.[6];
      };

      it("rides above the ground by the height of the belt", () => {
        const onGround = itemY(undefined);
        const onBelt = itemY({ type: "conveyor", data: conduitData });

        expect(onBelt).toBe((onGround ?? 0) - RAISE);
      });

      it("stays on the ground over a conduit which carries nothing", () => {
        const other =
          conduitTypes.find(type => type !== "conveyor") ??
          raise(new Error("Every conduit is a belt"));

        expect(itemY({ type: other, data: conduitData })).toBe(
          itemY(undefined)
        );
      });

      it("stays on the ground when the belt's sprite does not lift", () => {
        const flat = FACINGS.find(dir => dir !== facing) ?? facing;

        expect(
          itemY({ type: "conveyor", data: { ...conduitData, facing: flat } })
        ).toBe(itemY(undefined));
      });
    });
  });

  describe("piles", () => {
    // The middle of the tile, which the camera is centred on.
    const middle = vector.add(here, 0.5);
    const tileOnScreen = [
      middleX - PX_PER_TILE / 2,
      middleY - PX_PER_TILE / 2,
      PX_PER_TILE,
      PX_PER_TILE,
    ];

    const withPile = (held: boolean) => {
      const world = new World();
      const id = createPile(world, middle);
      if (held) {
        world.entities.add(id, "inventory", {
          items: { [itemType]: { count: 1 } },
        });
      }
      return { world, id };
    };

    it.each([false, true])(
      "covers its tile, with no shadow, whether it holds something: %s",
      held => {
        const { world } = withPile(held);

        const { context } = run(world, middle);

        expect(drawnNames(context)).toEqual([PILE_SPRITE]);
        expect(context.drawImage.mock.calls[0]?.slice(5)).toEqual(tileOnScreen);
      }
    );

    describe("making something", () => {
      const recipe = findRecipeId();
      const outputName = `item_${getRecipe(recipe).outputs[0]?.type}`;
      const CHUNKS = (TILE_SIZE / 2) ** 2;

      const making = (process: Process, held: Inventory = { items: {} }) => {
        const { world, id } = withPile(false);
        world.entities.add(id, "process", process);
        world.entities.add(id, "inventory", held);
        return { world, id };
      };

      it("draws nothing over the slab while idle", () => {
        const { world } = withPile(false);

        const { context } = run(world, middle);

        expect(drawnNames(context)).toEqual([PILE_SPRITE]);
      });

      it("shows the output in front of the slab, faint, before any materials", () => {
        const { world } = making({ type: "queued", recipe });

        const { context } = run(world, middle);

        expect(drawnNames(context)).toEqual([PILE_SPRITE, outputName]);
      });

      it("lifts the output off the slab, at its own size", () => {
        const { world } = making({ type: "queued", recipe });

        const { context } = run(world, middle);

        const [x, y, width, height] = tileOnScreen;
        expect(context.drawImage.mock.calls[1]?.slice(5)).toEqual([
          x,
          (y ?? 0) - PILE_RAISE,
          width,
          height,
        ]);
      });

      it("does not fill in as materials are added", () => {
        const held: Inventory = { items: {} };
        for (const { type: tpe, count } of getRecipe(recipe).inputs) {
          held.items[tpe] = { count };
        }
        const { world } = making({ type: "queued", recipe }, held);

        const { context } = run(world, middle);

        // Just the slab and the faint whole item.
        expect(context.drawImage).toHaveBeenCalledTimes(2);
      });

      it.each([0, 0.25, 0.5, 1])(
        "fills in as many chunks as the work is done: %s",
        progress => {
          const { world } = making({ type: "crafting", recipe, progress });

          const { context } = run(world, middle);

          // The slab, the faint whole item, then its filled chunks.
          expect(context.drawImage).toHaveBeenCalledTimes(
            2 + Math.round(progress * CHUNKS)
          );
        }
      );

      it("stands on the slab's lower edge when the slab lifts nothing", () => {
        const flat = spriteOf({ cells: [[0, 0]] });
        vi.mocked(getAtlas).mockReturnValue({
          ...atlas,
          sprites: new Map(atlas.sprites).set(PILE_SPRITE, flat),
        });
        const { world } = making({ type: "queued", recipe });

        const { context } = run(world, middle);

        const [x, y, width, height] = tileOnScreen;
        expect(context.drawImage.mock.calls[1]?.slice(5)).toEqual([
          x,
          y,
          width,
          height,
        ]);
      });

      it("draws nothing of the output when zoomed out", () => {
        const { world } = making({ type: "crafting", recipe, progress: 0 });

        const { context } = run(world, middle, {
          camera: { center: middle, zoom: 2 },
        });

        expect(context.drawImage).not.toHaveBeenCalled();
      });

      it("is targeted by a click on the part of the output above the slab", () => {
        const { world, id } = making({ type: "queued", recipe });

        const details = run(world, middle, {
          click: [middleX, middleY - PX_PER_TILE / 2 - PILE_RAISE / 2],
        }).args.pointerDetails.value;

        expect(details.target).toEqual({ domain: "entity", type: "pile", id });
      });
    });

    it("is drawn before whatever stands on its tile", () => {
      const { world } = withPile(false);
      // Near the top of the tile, higher up than the pile's own position.
      createRobot(world, vector.add(here, [0.5, 0.1]));

      const { context } = run(world, middle);

      expect(drawnNames(context)).toEqual([
        PILE_SPRITE,
        "shadow",
        "robot_down",
      ]);
    });

    it("is a smaller square when zoomed out, leaving the ground in view", () => {
      const { world } = withPile(false);
      // Still zoomed out, with the flat square on whole pixels.
      const zoom = 2;
      const side = 2 ** zoom / 2;

      const { context } = run(world, middle, {
        camera: { center: middle, zoom },
      });

      expect(context.fillRect).toHaveBeenCalledExactlyOnceWith(
        middleX - side / 2,
        middleY - side / 2,
        side,
        side
      );
    });

    it("is targeted by a click on its tile", () => {
      const { world, id } = withPile(false);

      const details = run(world, middle, {
        click: [middleX - PX_PER_TILE / 4, middleY - PX_PER_TILE / 4],
      }).args.pointerDetails.value;

      expect(details.target).toEqual({ domain: "entity", type: "pile", id });
    });
  });

  describe("clicking", () => {
    const clickAt = (world: World, centre: Pos, click: Pos) =>
      run(world, centre, { click }).args.pointerDetails.value;

    it("says there was no click, and targets nothing, when the button was not pressed", () => {
      const world = new World();
      const { pos } = structureAt(world, [30, 40]);

      const { args } = run(world, pos);

      expect(args.pointerDetails.value).toMatchObject({
        clicked: false,
        target: null,
      });
    });

    it("targets the structure clicked, and says where in the world", () => {
      const world = new World();
      const { pos, regionId, subTileId } = structureAt(world, [30, 40]);

      // The middle of the sprite, a tile above the ground line.
      const details = clickAt(world, pos, [middleX, middleY - PX_PER_TILE]);

      expect(details.clicked).toBe(true);
      expect(details.target).toEqual({
        domain: "structure",
        type: structure.type,
        regionId,
        subTileId,
      });
      expect(details.worldPos).toEqual(vector.sub(pos, [0, 1]));
    });

    it("targets nothing when the click is off every sprite, but still says where", () => {
      const world = new World();
      const { pos } = structureAt(world, [30, 40]);

      const click: Pos = [1, 1];

      const details = clickAt(world, pos, click);

      expect(details.target).toBeNull();
      expect(details.worldPos).toEqual(
        pipe(
          click,
          vector.sub([middleX, middleY]),
          vector.divide(PX_PER_TILE),
          vector.add(pos)
        )
      );
    });

    it("targets the sprite whose middle is nearest where overlapping sprites are clicked", () => {
      const world = new World();
      const back = structureAt(world, [30, 40]);
      const front = structureAt(world, [30, 41], otherStructure);
      // The back one's middle is a tile higher than the front one's, and the
      // sprites overlap between the two.
      const backMiddle = middleY - PX_PER_TILE;
      const frontMiddle = middleY;

      const nearBack = clickAt(world, back.pos, [
        middleX,
        backMiddle + PX_PER_TILE / 4,
      ]);
      const nearFront = clickAt(world, back.pos, [
        middleX,
        frontMiddle - PX_PER_TILE / 4,
      ]);

      expect(nearBack.target).toMatchObject({
        domain: "structure",
        subTileId: back.subTileId,
      });
      expect(nearFront.target).toMatchObject({
        domain: "structure",
        subTileId: front.subTileId,
      });
    });

    it("targets the robot or player clicked", () => {
      const world = new World();
      const id: EntityId = createRobot(world, here);

      const details = clickAt(world, here, [middleX, middleY - 1]);

      expect(details.target).toEqual({ domain: "entity", type: "robot", id });
    });

    it("targets a dropped item clicked", () => {
      const world = new World();
      const id = createItem(world, { type: itemType, count: 1 }, here);

      const details = clickAt(world, here, [middleX, middleY - 1]);

      expect(details.target).toEqual({ domain: "entity", type: "item", id });
    });
  });
});
