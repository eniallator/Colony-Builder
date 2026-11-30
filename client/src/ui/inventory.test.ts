import {
  createItem,
  itemIds,
  placeables,
  unsafeEntityId,
  World,
  type Inventory,
  type ItemId,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement, toElement } from "niall-utils/ui";
import { Vector } from "vectyped";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAtlas, type Atlas, type AtlasSprite } from "../render/atlas.ts";
import type { State } from "../state.ts";
import { addTestDialog } from "./dialog-test-utils.ts";
import type { Dialog } from "./dialog.ts";
import {
  itemLabels,
  renderInventoryDialog,
  renderInventoryList,
  setupInventoryDialog,
} from "./inventory.ts";
import type { Picking } from "./picking.ts";
import { createStateful } from "./types.ts";

vi.mock("../render/atlas.ts", () => ({ getAtlas: vi.fn() }));

const [itemB] = itemIds;
const labelB = itemLabels[itemB];
// Searching for B's label mustn't find A as well.
const itemA =
  itemIds.find(
    id => !itemLabels[id].toLowerCase().includes(labelB.toLowerCase())
  ) ?? raise(new Error("Every label contains the one searched for"));
const labelA = itemLabels[itemA];

// A count big enough to need a thousands separator, so localising shows.
const bigCount = 1234;
const smallCount = 2;

const stackOf = (count: number): { count: number; data: true } => ({
  count,
  data: true,
});

const inventory: Inventory = {
  [itemA]: stackOf(bigCount),
  [itemB]: stackOf(smallCount),
};

// What a full list reads as, row by row.
const fullList = [
  `${labelA} ${bigCount.toLocaleString()}`,
  `${labelB} ${smallCount}`,
];

const itemWhich = (placeable: boolean): ItemId =>
  itemIds.find(id => (placeables[id] != null) === placeable) ??
  raise(new Error(`No item with placeable: ${placeable}`));

/** A stack of `id` big enough to place one, if it can be placed. */
const enoughOf = (id: ItemId) => stackOf(placeables[id]?.cost ?? smallCount);

const atlasWith = (sprites: Atlas["sprites"]): Atlas => ({
  tileSize: 16,
  sheet: { width: 64, height: 32 } as ImageBitmap,
  sprites,
});

const itemSprite = {
  mode: "variants",
  cells: [[2, 1]],
  colour: "#b07840",
  ground: 0,
  frames: [],
} satisfies AtlasSprite;

const texts = (list: HTMLUListElement) =>
  [...list.children].map(child =>
    child.textContent.trim().replace(/\s+/g, " ")
  );

describe("renderInventoryList rows", () => {
  const rowOf = (count: number) => {
    const list = toElement("<ul></ul>");
    renderInventoryList(list, "", { [itemA]: stackOf(count) });
    return getElement("li", list);
  };

  it("shows the icon, label and localised count", () => {
    const row = rowOf(bigCount);

    expect(row.classList.contains("item")).toBe(true);
    expect(row.querySelector(".icon")).not.toBeNull();
    expect(row.querySelector(".label")?.textContent).toBe(labelA);
    expect(row.querySelector(".count")?.textContent).toBe(
      bigCount.toLocaleString()
    );
  });

  it("ends with a place button, then a drop button", () => {
    const row = rowOf(smallCount);

    expect([...row.children].slice(-2)).toEqual([
      getElement(".place", row),
      getElement(".drop", row),
    ]);
  });
});

describe("renderInventoryList drop buttons", () => {
  const list = toElement("<ul></ul>");
  const button = () => getElement<HTMLButtonElement>(".drop", list);

  it.each([true, false])(
    "can be used whether or not the item is placeable: %s",
    placeable => {
      renderInventoryList(list, "", {
        [itemWhich(placeable)]: stackOf(smallCount),
      });

      expect(button().disabled).toBe(false);
    }
  );

  it("cannot be used while the inventory is read only", () => {
    renderInventoryList(list, "", inventory, true);
    expect(button().disabled).toBe(true);

    // The same row, now showing an inventory which can be used.
    renderInventoryList(list, "", inventory);
    expect(button().disabled).toBe(false);
  });
});

describe("renderInventoryList place buttons", () => {
  const list = toElement("<ul></ul>");
  const button = () => getElement<HTMLButtonElement>(".place", list);

  it.each([true, false])(
    "can be used if the item is placeable: %s",
    placeable => {
      const itemId = itemWhich(placeable);

      renderInventoryList(list, "", { [itemId]: enoughOf(itemId) });

      expect(button().disabled).toBe(!placeable);
      expect(button().classList.contains("short")).toBe(false);
    }
  );

  // An item which takes more than one to place.
  const costly =
    itemIds.find(id => (placeables[id]?.cost ?? 0) > 1) ??
    raise(new Error("Nothing takes more than one to place"));
  const { cost, type } =
    placeables[costly] ?? raise(new Error("Not placeable"));

  it("says how many more are needed, until there are enough", () => {
    renderInventoryList(list, "", { [costly]: stackOf(cost - 1) });

    expect(button().disabled).toBe(true);
    expect(button().classList.contains("short")).toBe(true);
    expect(button().title).toBe(
      `Need 1 more ${itemLabels[costly]} to place a ${type}`
    );

    renderInventoryList(list, "", { [costly]: stackOf(cost) });

    expect(button().disabled).toBe(false);
    expect(button().classList.contains("short")).toBe(false);
    expect(button().title).toBe(`Place ${type}`);
  });

  it("says nothing is missing from a read only inventory", () => {
    renderInventoryList(list, "", { [costly]: stackOf(cost - 1) }, true);

    expect(button().classList.contains("short")).toBe(false);
    expect(button().title).toBe("Place");
  });

  it("cannot be used while the inventory is read only", () => {
    const itemId = itemWhich(true);
    const held = { [itemId]: enoughOf(itemId) };

    renderInventoryList(list, "", held, true);
    expect(button().disabled).toBe(true);

    // The same row, now showing an inventory which can be used.
    renderInventoryList(list, "", held);
    expect(button().disabled).toBe(false);
  });
});

describe("renderInventoryList icons", () => {
  const held: Inventory = { [itemA]: stackOf(smallCount) };
  const icon = (list: HTMLUListElement) => getElement(".icon", list);

  beforeEach(() => {
    vi.mocked(getAtlas).mockReset();
  });

  it("leaves the icon blank until the atlas loads", () => {
    const list = toElement("<ul></ul>");

    renderInventoryList(list, "", held);

    expect(icon(list).dataset["painted"]).toBeUndefined();
  });

  it("leaves the icon blank when the atlas has no sprite for the item", () => {
    vi.mocked(getAtlas).mockReturnValue(atlasWith(new Map()));
    const list = toElement("<ul></ul>");

    renderInventoryList(list, "", held);

    expect(icon(list).dataset["painted"]).toBeUndefined();
  });

  it("offsets the atlas sheet to the item's cell and tints the row", () => {
    vi.mocked(getAtlas).mockReturnValue(
      atlasWith(new Map([[`item_${itemA}`, itemSprite]]))
    );
    const list = toElement("<ul></ul>");

    renderInventoryList(list, "", held);

    const { style, dataset } = icon(list);
    expect(dataset["painted"]).toBe("");
    expect(style.getPropertyValue("--atlas-url")).toBe(
      'url("textures/atlas.png")'
    );
    expect(style.getPropertyValue("--cell-x")).toBe("2");
    expect(style.getPropertyValue("--cell-y")).toBe("1");
    expect(style.getPropertyValue("--sheet-cols")).toBe("4");
    expect(style.getPropertyValue("--sheet-rows")).toBe("2");
    expect(getElement("li", list).style.getPropertyValue("--item-color")).toBe(
      itemSprite.colour
    );
  });

  it("paints each row only once", () => {
    vi.mocked(getAtlas).mockReturnValue(
      atlasWith(new Map([[`item_${itemA}`, itemSprite]]))
    );
    const list = toElement("<ul></ul>");

    renderInventoryList(list, "", held);
    renderInventoryList(list, "", held);

    expect(getAtlas).toHaveBeenCalledOnce();
  });
});

describe("renderInventoryList", () => {
  const list = toElement("<ul></ul>");

  it("renders a row per item", () => {
    renderInventoryList(list, "", inventory);

    expect(texts(list)).toEqual(fullList);
  });

  it("filters by label, ignoring case and surrounding whitespace", () => {
    renderInventoryList(list, `  ${labelB.toUpperCase()} `, inventory);

    expect(texts(list)).toEqual([`${labelB} ${smallCount}`]);
  });

  it("says when nothing matches the search", () => {
    renderInventoryList(list, "not in any label", inventory);

    expect(texts(list)).toEqual(["No matching items"]);
  });

  it("says when the inventory is empty", () => {
    renderInventoryList(list, "", {});

    expect(texts(list)).toEqual(["Empty"]);
  });

  it("shows nothing for an emptied slot", () => {
    renderInventoryList(list, "", { [itemA]: undefined });

    expect(texts(list)).toEqual(["Empty"]);
  });

  it("treats a missing inventory as empty", () => {
    renderInventoryList(list, "");

    expect(texts(list)).toEqual(["Empty"]);
  });

  it("removes rows that no longer match", () => {
    renderInventoryList(list, "", inventory);
    renderInventoryList(list, labelB, inventory);

    expect(list.children).toHaveLength(1);
  });

  it("updates existing rows in place", () => {
    renderInventoryList(list, "", { [itemB]: stackOf(smallCount) });
    const row = list.children[0];

    renderInventoryList(list, "", { [itemB]: stackOf(smallCount + 1) });

    expect(list.children[0]).toBe(row);
    expect(texts(list)).toEqual([`${labelB} ${smallCount + 1}`]);
  });

  it("adds rows for new items without touching existing ones", () => {
    renderInventoryList(list, "", { [itemB]: stackOf(smallCount) });
    const row = list.children[0];

    renderInventoryList(list, "", inventory);

    expect(list.children[1]).toBe(row);
    expect(texts(list)).toEqual(fullList);
  });

  it("replaces the placeholder once items arrive", () => {
    renderInventoryList(list, "", {});
    renderInventoryList(list, "", inventory);

    expect(list.querySelector(".empty")).toBeNull();
    expect(list.children).toHaveLength(Object.keys(inventory).length);
  });
});

describe("renderInventoryDialog", () => {
  let list: HTMLUListElement;

  beforeEach(() => {
    document.body.replaceChildren();
    list = getElement<HTMLUListElement>("ul", addTestDialog());
  });

  it("shows the entity's live inventory", () => {
    const world = new World();
    // A dropped item, so the inventory starts with only what is put in it here.
    const id = createItem(
      world,
      { id: itemA, ...stackOf(bigCount) },
      Vector.zero(2)
    );

    renderInventoryDialog(world, id, false);
    world.entities.get(id, "inventory")[itemA] = stackOf(smallCount);
    renderInventoryDialog(world, id, false);

    expect(texts(list)).toEqual([`${labelA} ${smallCount}`]);
  });

  it("is empty for an entity which is not there", () => {
    renderInventoryDialog(new World(), unsafeEntityId(1), false);

    expect(texts(list)).toEqual(["Empty"]);
  });
});

describe("setupInventoryDialog", () => {
  let element: HTMLDialogElement;
  let state: Pick<State, "playerId" | "dialog" | "picking" | "send">;

  beforeEach(() => {
    state = {
      dialog: createStateful<Dialog | null>(null),
      picking: createStateful<Picking | null>(null),
      send: vi.fn(),
    };
    document.body.replaceChildren(
      toElement('<button id="inventory-btn"></button>')
    );
    element = addTestDialog();
    setupInventoryDialog(state);
  });

  it("opens the player's inventory with a cleared search", () => {
    const playerId = unsafeEntityId(1);
    state.playerId = playerId;
    const search = getElement<HTMLInputElement>(".search", element);
    search.value = "stale";

    getElement("#inventory-btn").click();

    expect(search.value).toBe("");
    expect(state.dialog.value).toEqual({
      type: "inventory",
      entityId: playerId,
    });
    expect(element.open).toBe(true);
  });

  it("does nothing before the player is known", () => {
    getElement("#inventory-btn").click();

    expect(state.dialog.value).toBeNull();
    expect(element.open).toBe(false);
  });

  /** A row of the open dialog's list, holding `id`. */
  const listed = (id: ItemId) => {
    const list = getElement<HTMLUListElement>("ul", element);
    renderInventoryList(list, "", { [id]: enoughOf(id) });
    element.open = true;
    return getElement("li", list);
  };
  const clickOn = (target: Element) => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };

  it("has the player pick where to place an item, closing the dialog", () => {
    const entityId = unsafeEntityId(1);
    state.playerId = entityId;
    const itemId = itemWhich(true);

    clickOn(getElement(".place .px-icon", listed(itemId)));

    expect(state.picking.value).toEqual({
      type: "placeItem",
      itemId,
      entityId,
    });
    expect(element.open).toBe(false);
  });

  it("does not place before the player is known", () => {
    clickOn(getElement(".place .px-icon", listed(itemWhich(true))));

    expect(state.picking.value).toBeNull();
    expect(element.open).toBe(true);
  });

  it("does not place an item which can't be placed", () => {
    state.playerId = unsafeEntityId(1);

    clickOn(getElement(".place .px-icon", listed(itemWhich(false))));

    expect(state.picking.value).toBeNull();
    expect(element.open).toBe(true);
  });

  it("does not place from a read only inventory", () => {
    state.playerId = unsafeEntityId(1);
    const row = listed(itemWhich(true));
    getElement<HTMLButtonElement>(".place", row).disabled = true;

    clickOn(getElement(".place .px-icon", row));

    expect(state.picking.value).toBeNull();
    expect(element.open).toBe(true);
  });

  it("has the player drop an item, keeping the dialog open", () => {
    state.playerId = unsafeEntityId(1);
    const itemId = itemWhich(false);

    clickOn(getElement(".drop .px-icon", listed(itemId)));

    expect(state.send).toHaveBeenCalledExactlyOnceWith({
      type: "dropItem",
      itemId,
    });
    expect(state.picking.value).toBeNull();
    expect(element.open).toBe(true);
  });

  it("does not drop before the player is known", () => {
    clickOn(getElement(".drop .px-icon", listed(itemWhich(false))));

    expect(state.send).not.toHaveBeenCalled();
  });

  it("does not drop from a read only inventory", () => {
    state.playerId = unsafeEntityId(1);
    const row = listed(itemWhich(false));
    getElement<HTMLButtonElement>(".drop", row).disabled = true;

    clickOn(getElement(".drop .px-icon", row));

    expect(state.send).not.toHaveBeenCalled();
  });

  it("does not place from a click on bare text in the list", () => {
    const text = document.createTextNode("text");
    listed(itemWhich(true)).after(text);

    text.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(state.picking.value).toBeNull();
  });

  it("does not place from a click elsewhere on a row", () => {
    clickOn(getElement(".label", listed(itemWhich(true))));

    expect(state.picking.value).toBeNull();
    expect(element.open).toBe(true);
  });
});
