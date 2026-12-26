import {
  buildingTypes,
  defaultWorldConfig,
  setWorldConfig,
  termsOf,
  unsafeEntityId,
  World,
  type Inventory,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultClientConfig } from "../../../config/index.ts";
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
  defaultClientConfig.localisation;

const { tool } = defaultWorldConfig.placing;
// The first building is the first row, and what it takes the chips.
const [building] = buildingTypes;
// The tool is held rather than used up, so it is no material.
const materials = (
  termsOf({ domain: "entity", type: building })?.needs ?? []
).filter(({ count }) => count > 0);
const [firstMaterial = raise(new Error("Building takes nothing"))] = materials;

let element: HTMLDialogElement;

beforeEach(() => {
  document.body.replaceChildren();
  element = addTestDialog();
  vi.mocked(paintItemIcon).mockClear();
});

afterEach(() => {
  setWorldConfig(defaultWorldConfig);
});

const list = () => getElement("section[data-tab=build] ul", element);
const rows = () => [...list().querySelectorAll<HTMLElement>("li[data-key]")];
const row = () => rows()[0] ?? raise(new Error("No row"));
const tab = () => getElement('[role="tab"][data-tab="build"]', element);
const text = (el: Element) => el.textContent.replaceAll(/\s+/g, " ").trim();
const chip = (type: string) => getElement(`.chip[data-item="${type}"]`, row());

// The tool which builds, and nothing else.
const tools = (): Inventory["items"] => ({ [tool]: { count: 1 } });

// The tool, and everything the site of the first building takes.
const stocked = (): Inventory["items"] => ({
  ...tools(),
  ...Object.fromEntries(materials.map(({ type, count }) => [type, { count }])),
});

// A player holding `held`, which the tab shows.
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

  it("is for a player holding the tool which builds", () => {
    expect(visibleTo(tools())).toBe(true);
  });

  it.each([
    ["holding nothing", {}],
    ["holding none of the tool", { [tool]: undefined }],
    ["not known yet", undefined],
  ])("is not for a player %s", (_case, held) => {
    expect(visibleTo(held)).toBe(false);
  });
});

describe("buildTab render", () => {
  it("lists a row for every building", () => {
    shownTo(tools());

    expect(rows().map(({ dataset }) => dataset["key"])).toEqual([
      ...buildingTypes,
    ]);
  });

  it("names the building", () => {
    shownTo(tools());

    expect(text(getElement(".made", row()))).toBe(entityLabels[building]);
  });

  it("shows each material below it as a chip of Nx and its name", () => {
    shownTo(tools());

    expect([...row().querySelectorAll<HTMLElement>(".chip")].map(text)).toEqual(
      materials.map(({ type, count }) => `${count}x ${itemLabels[type]}`)
    );
  });

  it("marks the materials the player holds enough of", () => {
    shownTo({
      ...tools(),
      [firstMaterial.type]: { count: firstMaterial.count },
    });

    expect(chip(firstMaterial.type).classList.contains("met")).toBe(true);
  });

  it("leaves the materials the player is short of unmarked", () => {
    shownTo({
      ...tools(),
      [firstMaterial.type]: { count: firstMaterial.count - 1 },
    });

    expect(chip(firstMaterial.type).classList.contains("met")).toBe(false);
  });

  it("enables a building the player holds everything for", () => {
    shownTo(stocked());

    expect(getElement<HTMLButtonElement>(".choose", row()).disabled).toBe(
      false
    );
  });

  it("disables a building the player is short of a material for", () => {
    shownTo({
      ...stocked(),
      [firstMaterial.type]: { count: firstMaterial.count - 1 },
    });

    expect(getElement<HTMLButtonElement>(".choose", row()).disabled).toBe(true);
  });

  it("paints the tab, the row and each chip with the sprite of what they are", () => {
    shownTo(tools());

    expect(paintItemIcon).toHaveBeenCalledWith(tab(), tool);
    expect(paintItemIcon).toHaveBeenCalledWith(row(), tool);
    for (const { type } of materials) {
      expect(paintItemIcon).toHaveBeenCalledWith(chip(type), type);
    }
  });

  it("leaves out what can't be built", () => {
    setWorldConfig({
      ...defaultWorldConfig,
      processing: { ...defaultWorldConfig.processing, construction: {} },
    });

    shownTo(tools());

    expect(text(list())).toBe("Nothing to build");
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

  // Sets the tab up for a player, who is shown what `held` lets be built.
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
    const { playerId } = setup(stocked());
    element.open = true;

    click(getElement(".made", row()));

    expect(picking.value).toEqual({
      type: "place",
      kind: { domain: "entity", type: building },
      entityId: playerId,
    });
    expect(element.open).toBe(false);
  });

  it("picks nothing for a click which is on no building", () => {
    setup(stocked());
    element.open = true;
    const bare = document.createTextNode("");
    list().append(bare);

    click(list());
    click(bare);

    expect(picking.value).toBeNull();
    expect(element.open).toBe(true);
  });

  it("picks nothing for a building the player can't afford yet", () => {
    setup(tools());

    click(getElement(".made", row()));

    expect(picking.value).toBeNull();
  });

  it("picks nothing once the tool is gone", () => {
    const { world, playerId } = setup(stocked());
    world.entities.get(playerId, "inventory").items[tool] = undefined;

    click(getElement(".made", row()));

    expect(picking.value).toBeNull();
  });

  it("picks nothing before the player is known", () => {
    setup(stocked(), false);

    click(getElement(".made", row()));

    expect(picking.value).toBeNull();
  });
});
