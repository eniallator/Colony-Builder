import {
  buildingOf,
  defaultDataConfig,
  getRecipe,
  unsafeEntityId,
  World,
  type Inventory,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Picking } from "../../../input/picking.ts";
import type { State } from "../../../state.ts";
import { createStateful, type Stateful } from "../../types.ts";
import { paintItemIcon } from "../../widgets/item.ts";
import { buildTab } from "./build.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

vi.mock(import("../../widgets/item.ts"), async importOriginal => ({
  ...(await importOriginal()),
  paintItemIcon: vi.fn(),
}));

const { items: itemLabels, entities: entityLabels } =
  defaultDataConfig.localisation;

const [founder, founding] =
  [...defaultDataConfig.placing.placeables].find(
    ([, placeable]) => buildingOf(placeable) != null
  ) ?? raise(new Error("Nothing founds a building"));
const building = buildingOf(founding) ?? raise(new Error("Not a building"));
const materials = getRecipe(
  defaultDataConfig.processing.construction.get(building)?.recipe ??
    raise(new Error("The building can't be built"))
).inputs;
const [firstMaterial = raise(new Error("Building takes nothing"))] = materials;

let element: HTMLDialogElement;

beforeEach(() => {
  document.body.replaceChildren();
  element = addTestDialog();
  vi.mocked(paintItemIcon).mockClear();
});

const list = () => getElement("section[data-tab=build] ul", element);
const rows = () => [...list().querySelectorAll<HTMLElement>("li[data-key]")];
const row = () => rows()[0] ?? raise(new Error("No row"));
const tab = () => getElement('[role="tab"][data-tab="build"]', element);
const text = (el: Element) => el.textContent.replaceAll(/\s+/g, " ").trim();
const chip = (type: string) => getElement(`.chip[data-item="${type}"]`, row());

/** What it takes to found the building. */
const founders = (count: number = founding.cost): Inventory["items"] => ({
  [founder]: { count },
});

/** A player holding `held`, which the tab shows. */
const shownTo = (held: Inventory["items"]) => {
  const world = new World();
  const playerId = world.entities.spawn({ inventory: { items: held } });
  buildTab.render(world, playerId, playerId, 0);
  return { world, playerId };
};

describe("buildTab visible", () => {
  const visibleTo = (held: Inventory["items"] | undefined) => {
    const world = new World();
    const playerId =
      held != null
        ? world.entities.spawn({ inventory: { items: held } })
        : undefined;
    return buildTab.visible?.(world, unsafeEntityId(0), playerId);
  };

  it("is for a player holding what founds a building", () => {
    expect(visibleTo(founders())).toBe(true);
  });

  it.each([
    ["holding too few", founders(founding.cost - 1)],
    ["holding nothing", {}],
    ["not known yet", undefined],
  ])("is not for a player %s", (_case, held) => {
    expect(visibleTo(held)).toBe(false);
  });
});

describe("buildTab render", () => {
  it("lists a row for each building the player's items found", () => {
    shownTo(founders());

    expect(rows().map(({ dataset }) => dataset["key"])).toEqual([building]);
  });

  it("names the building", () => {
    shownTo(founders());

    expect(text(getElement(".made", row()))).toBe(entityLabels[building]);
  });

  it("shows each material below it as a chip of Nx and its name", () => {
    shownTo(founders());

    expect([...row().querySelectorAll<HTMLElement>(".chip")].map(text)).toEqual(
      materials.map(({ type, count }) => `${count}x ${itemLabels[type]}`)
    );
  });

  it("marks the materials the player holds enough of", () => {
    shownTo({
      ...founders(),
      [firstMaterial.type]: { count: firstMaterial.count },
    });

    expect(chip(firstMaterial.type).classList.contains("met")).toBe(true);
  });

  it("leaves the materials the player is short of unmarked", () => {
    shownTo({
      ...founders(),
      [firstMaterial.type]: { count: firstMaterial.count - 1 },
    });

    expect(chip(firstMaterial.type).classList.contains("met")).toBe(false);
  });

  it("paints the tab, the row and each chip with the sprite of what they are", () => {
    shownTo(founders());

    expect(paintItemIcon).toHaveBeenCalledWith(tab(), founder);
    expect(paintItemIcon).toHaveBeenCalledWith(row(), founder);
    for (const { type } of materials) {
      expect(paintItemIcon).toHaveBeenCalledWith(chip(type), type);
    }
  });

  it("says when nothing can be built, leaving the tab bare", () => {
    shownTo({});

    expect(text(list())).toBe("Nothing to build");
    expect(paintItemIcon).not.toHaveBeenCalled();
  });

  it("treats a player who isn't known as holding nothing", () => {
    buildTab.render(new World(), unsafeEntityId(0), undefined, 0);

    expect(text(list())).toBe("Nothing to build");
  });
});

describe("buildTab setup", () => {
  let picking: Stateful<Picking | null>;

  /** Sets the tab up for a player, who is shown what `held` founds. */
  const setup = (held: Inventory["items"], known = true) => {
    const { world, playerId } = shownTo(held);
    picking = createStateful<Picking | null>(null);
    const state: State = {
      ...createSystemArgs({ world }),
      playerId: known ? playerId : undefined,
      picking,
    };
    buildTab.setup?.(state);
    return { world, playerId };
  };

  const click = (target: Node) => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };

  it("has the player pick where a clicked building goes, out of the way", () => {
    const { playerId } = setup(founders());
    element.open = true;

    click(getElement(".made", row()));

    expect(picking.value).toEqual({
      type: "placeItem",
      itemType: founder,
      entityId: playerId,
    });
    expect(element.open).toBe(false);
  });

  it("picks nothing for a click which is on no building", () => {
    setup(founders());
    element.open = true;
    const bare = document.createTextNode("");
    list().append(bare);

    click(list());
    click(bare);

    expect(picking.value).toBeNull();
    expect(element.open).toBe(true);
  });

  it("picks nothing once what founds the building is gone", () => {
    const { world, playerId } = setup(founders());
    world.entities.get(playerId, "inventory").items[founder] = undefined;

    click(getElement(".made", row()));

    expect(picking.value).toBeNull();
  });

  it("picks nothing before the player is known", () => {
    setup(founders(), false);

    click(getElement(".made", row()));

    expect(picking.value).toBeNull();
  });
});
