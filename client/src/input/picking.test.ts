import {
  buildingTypes,
  createPile,
  createRobot,
  createSite,
  defaultDataConfig,
  itemTypes,
  placedName,
  regionPosToId,
  structureTypes,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  worldPosToRegionIds,
  type Pos,
} from "@colony-builder/shared";
import { raise, tuple } from "niall-utils/core";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import type { ClickableTarget, PointerDetails } from "./clickable.ts";
import {
  describePicking,
  gatherableAt,
  pickedTask,
  type PickedTask,
} from "./picking.ts";

const { placeables } = defaultDataConfig.placing;
const { localisation } = defaultDataConfig;

// One which goes anywhere.
const itemType =
  itemTypes.find(tpe => {
    const found = placeables.get(tpe);
    return found?.rules.length === 0 && found.type !== "pile";
  }) ?? raise(new Error("Nothing can be placed anywhere"));
/** The item which goes down as a pile. */
const pileItem =
  itemTypes.find(tpe => placeables.get(tpe)?.type === "pile") ??
  raise(new Error("Nothing places a pile"));
const self = unsafeEntityId(1);
const other = unsafeEntityId(2);
const worldPos: Pos = [5.5, 6.5];
/** The tiles which can be gathered from, and what each is titled. */
const deposits = [...defaultDataConfig.drops.tiles.keys()].map(tile =>
  tuple(tile, localisation.tiles[tile])
);
const [deposit = raise(new Error("No tile can be gathered from"))] =
  deposits.map(([tile]) => tile);

// as-never-needed: it has to be outside `PickedTask`, so no typed value fits.
const unknownTask = { type: "unknown" } as never;

const worldOf = (tile: (typeof tiles)[number]) => {
  const world = new World();
  world.terrain.add(
    regionPosToId(unsafeRegionPos([0, 0])),
    Array.from({ length: defaultDataConfig.world.regionSideLength ** 2 }, () =>
      tileToId(tile)
    )
  );
  return world;
};
const at = (
  target: ClickableTarget | null = null,
  position: Pos | null = worldPos
): PointerDetails => ({ target, worldPos: position, clicked: true });
const robot = (id = other): ClickableTarget => ({
  domain: "entity",
  type: "robot",
  id,
});
const picked = (
  task: PickedTask,
  details: PointerDetails,
  world = new World()
) => pickedTask({ ...task, entityId: self }, details, world);

describe("gatherableAt", () => {
  it.each(deposits)("gathers from %s", (tile, title) => {
    expect(gatherableAt(at(), worldOf(tile))).toEqual({
      title,
      task: { type: "gatherTile", target: worldPos, endsAt: undefined },
    });
  });

  it("gathers nothing from other terrain", () => {
    const barren =
      tiles.find(tile => deposits.every(([gathered]) => gathered !== tile)) ??
      raise(new Error("Every tile can be gathered from"));

    expect(gatherableAt(at(), worldOf(barren))).toBeNull();
    expect(gatherableAt(at(), new World())).toBeNull();
    expect(gatherableAt(at(null, null), worldOf(deposit))).toBeNull();
  });

  it.each(tuple("robot", "pile"))("gathers a %s", type => {
    const target = { domain: "entity", type, id: other } as const;

    expect(gatherableAt(at(target), new World())).toEqual({
      title: localisation.entities[type],
      task: { type: "gatherEntity", id: other, endsAt: undefined },
    });
  });

  it("gathers no other entity", () => {
    const target = { domain: "entity", type: "player", id: other } as const;

    expect(gatherableAt(at(target), worldOf(deposit))).toBeNull();
  });

  it("gathers a structure", () => {
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    const target = {
      domain: "structure",
      type: "tree",
      regionId,
      subTileId,
    } as const;

    expect(gatherableAt(at(target), new World())).toEqual({
      title: localisation.structures[target.type],
      task: {
        type: "gatherStructure",
        regionId,
        subTileId,
        endsAt: undefined,
      },
    });
  });

  it("gathers no structure which drops nothing", () => {
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    const type =
      structureTypes.find(
        tpe => !defaultDataConfig.drops.structures.has(tpe)
      ) ?? raise(new Error("Every structure drops something"));
    const target = {
      domain: "structure",
      type,
      regionId,
      subTileId,
    } as const;

    expect(gatherableAt(at(target), new World())).toBeNull();
  });

  it("throws on a target it does not know", () => {
    // as-never-needed: it has to be outside `ClickableTarget`.
    const unknownTarget = { domain: "unknown" } as never;

    expect(() => gatherableAt(at(unknownTarget), new World())).toThrow(
      "Value not exhausted"
    );
  });
});

describe("pickedTask", () => {
  it("gathers what is picked", () => {
    expect(picked({ type: "gather" }, at(robot()))).toEqual(
      gatherableAt(at(robot()), new World())?.task
    );
    expect(picked({ type: "gather" }, at())).toBeNull();
  });

  it("does not have anything gather itself", () => {
    expect(picked({ type: "gather" }, at(robot(self)))).toBeNull();
  });

  it("drops the inventory on the tile picked", () => {
    expect(picked({ type: "dropInventory" }, at())).toEqual({
      type: "dropInventory",
      target: vector.floor(worldPos),
    });
    expect(picked({ type: "dropInventory" }, at(null, null))).toBeNull();
  });

  it("places the item on the spot picked", () => {
    expect(picked({ type: "placeItem", itemType }, at())).toEqual({
      type: "placeItem",
      itemType,
      target: worldPos,
    });
    expect(picked({ type: "placeItem", itemType }, at(null, null))).toBeNull();
  });

  it("places nothing where it is not allowed", () => {
    const unplaceable =
      itemTypes.find(tpe => !placeables.has(tpe)) ??
      raise(new Error("Everything can be placed"));

    expect(
      picked({ type: "placeItem", itemType: unplaceable }, at())
    ).toBeNull();
  });

  describe("placing a building", () => {
    const [building] = buildingTypes;
    const ground =
      tiles.find(tile => tile !== "water") ??
      raise(new Error("Every tile is water"));

    it("places it on the spot picked, turned as asked", () => {
      expect(
        picked(
          { type: "placeBuilding", building, facing: "left" },
          at(),
          worldOf(ground)
        )
      ).toEqual({
        type: "placeBuilding",
        building,
        target: worldPos,
        facing: "left",
      });
    });

    it("places nothing where it is not allowed", () => {
      expect(
        picked({ type: "placeBuilding", building }, at(), worldOf("water"))
      ).toBeNull();
    });

    it("places nothing before the pointer is on the world", () => {
      expect(
        picked(
          { type: "placeBuilding", building },
          at(null, null),
          worldOf(ground)
        )
      ).toBeNull();
    });
  });

  it("works what is picked if it can process", () => {
    const world = new World();
    const processor = createPile(world, worldPos);
    const target: ClickableTarget = {
      domain: "entity",
      type: "pile",
      id: processor,
    };

    expect(picked({ type: "workProcess" }, at(target), world)).toEqual({
      type: "workProcess",
      processor,
    });
  });

  it("does not have a robot work a pile", () => {
    const world = new World();
    const processor = createPile(world, worldPos);
    const robotId = createRobot(world);
    const target: ClickableTarget = {
      domain: "entity",
      type: "pile",
      id: processor,
    };

    expect(
      pickedTask({ type: "workProcess", entityId: robotId }, at(target), world)
    ).toBeNull();
  });

  it("does not work a site which needs materials", () => {
    const world = new World();
    const id = createSite(
      world,
      worldPos,
      { type: "carpenter", facing: "right" },
      { items: {} }
    );
    const target: ClickableTarget = { domain: "entity", type: "site", id };

    expect(picked({ type: "workProcess" }, at(target), world)).toBeNull();
  });

  it("works nothing which can't process", () => {
    const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
    const structure: ClickableTarget = {
      domain: "structure",
      type: "tree",
      regionId,
      subTileId,
    };

    expect(picked({ type: "workProcess" }, at(robot()))).toBeNull();
    expect(picked({ type: "workProcess" }, at(structure))).toBeNull();
    expect(picked({ type: "workProcess" }, at())).toBeNull();
  });

  it("throws on a task it does not know", () => {
    expect(() => picked(unknownTask, at())).toThrow("Value not exhausted");
  });
});

describe("describePicking", () => {
  it.each([
    [{ type: "gather" }, "Picking what to gather"],
    [{ type: "dropInventory" }, "Picking where to drop"],
    [
      { type: "placeItem", itemType },
      `Placing ${placedName(placeables.get(itemType) ?? raise(new Error("Not placeable")))}`,
    ],
    [
      { type: "placeItem", itemType: pileItem },
      `Placing ${localisation.entities.pile}`,
    ],
    [{ type: "workProcess" }, "Picking what to work"],
  ] as const)("says what is being picked for %o", (task, text) => {
    expect(describePicking(task)).toBe(text);
  });

  it("names the item when it places nothing", () => {
    const unplaceable =
      itemTypes.find(tpe => !placeables.has(tpe)) ??
      raise(new Error("Everything can be placed"));

    expect(describePicking({ type: "placeItem", itemType: unplaceable })).toBe(
      `Placing ${localisation.items[unplaceable]}`
    );
  });

  it("says a building being placed can be turned", () => {
    const [building] = buildingTypes;

    expect(describePicking({ type: "placeBuilding", building })).toBe(
      `Placing ${localisation.entities[building]}: R turns it`
    );
  });

  it("throws on a task it does not know", () => {
    expect(() => describePicking(unknownTask)).toThrow("Value not exhausted");
  });
});
