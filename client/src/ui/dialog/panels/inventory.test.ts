import {
  defaultWorldConfig,
  itemTypes,
  unsafeEntityId,
  World,
  type Inventory,
  type ItemType,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { defaultClientConfig, placedName } from "../../../config/index.ts";
import {
  getAtlas,
  type Atlas,
  type AtlasSprite,
} from "../../../render/atlas.ts";
import type { State } from "../../../state.ts";
import { createStateful } from "../../types.ts";
import type { Dialog } from "../dialog.ts";
import {
  inventoryDialog,
  inventoryTab,
  renderInventoryList,
} from "./inventory.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

vi.mock("../../../render/atlas.ts", () => ({ getAtlas: vi.fn() }));

const { items: itemLabels } = defaultClientConfig.localisation;

const [itemB] = itemTypes;
const labelB = itemLabels[itemB];
// Searching for B's label mustn't find A as well.
const itemA =
  itemTypes.find(
    id => !itemLabels[id].toLowerCase().includes(labelB.toLowerCase())
  ) ?? raise(new Error("Every label contains the one searched for"));
const labelA = itemLabels[itemA];

// A count big enough to need a thousands separator, so localising shows.
const bigCount = 1234;
const smallCount = 2;

const stackOf = (count: number): { count: number } => ({ count });

const holding = (items: Inventory["items"] = {}): Inventory => ({ items });

const inventory = holding({
  [itemA]: stackOf(bigCount),
  [itemB]: stackOf(smallCount),
});

// What a full list reads as, row by row.
const fullList = [
  `${labelA} ${bigCount.toLocaleString()}`,
  `${labelB} ${smallCount}`,
];

const { placeables } = defaultWorldConfig.placing;

const itemWhich = (placeable: boolean): ItemType =>
  itemTypes.find(id => (placeables[id] != null) === placeable) ??
  raise(new Error(`No item with placeable: ${placeable}`));

// A stack of `id` big enough to place one, if it can be placed.
const enoughOf = (id: ItemType) => stackOf(placeables[id]?.cost ?? smallCount);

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
    renderInventoryList(list, "", holding({ [itemA]: stackOf(count) }));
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
      renderInventoryList(
        list,
        "",
        holding({ [itemWhich(placeable)]: stackOf(smallCount) })
      );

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
      const itemType = itemWhich(placeable);

      renderInventoryList(
        list,
        "",
        holding({ [itemType]: enoughOf(itemType) })
      );

      expect(button().disabled).toBe(!placeable);
      expect(button().classList.contains("short")).toBe(false);
    }
  );

  // An item which takes more than one to place.
  const costly =
    itemTypes.find(id => (placeables[id]?.cost ?? 0) > 1) ??
    raise(new Error("Nothing takes more than one to place"));
  const placeable = placeables[costly] ?? raise(new Error("Not placeable"));
  const { cost } = placeable;
  const placed = placedName(placeable.kind);

  it("says how many more are needed, until there are enough", () => {
    renderInventoryList(list, "", holding({ [costly]: stackOf(cost - 1) }));

    expect(button().disabled).toBe(true);
    expect(button().classList.contains("short")).toBe(true);
    expect(button().dataset["tip"]).toBe(
      `Need 1 more ${itemLabels[costly]} to place a ${placed}`
    );

    renderInventoryList(list, "", holding({ [costly]: stackOf(cost) }));

    expect(button().disabled).toBe(false);
    expect(button().classList.contains("short")).toBe(false);
    expect(button().dataset["tip"]).toBe(`Place ${placed}`);
  });

  it("offers the tool which builds nothing to place", () => {
    const { tool } = defaultWorldConfig.placing;

    renderInventoryList(list, "", holding({ [tool]: stackOf(smallCount) }));

    expect(button().disabled).toBe(true);
    expect(button().dataset["tip"]).toBe("Place");
  });

  it("says nothing is missing from a read only inventory", () => {
    const held = holding({ [costly]: stackOf(cost - 1) });

    renderInventoryList(list, "", held, true);

    expect(button().classList.contains("short")).toBe(false);
    expect(button().dataset["tip"]).toBe("Place");
  });

  it("cannot be used while the inventory is read only", () => {
    const itemType = itemWhich(true);
    const held = holding({ [itemType]: enoughOf(itemType) });

    renderInventoryList(list, "", held, true);
    expect(button().disabled).toBe(true);

    // The same row, now showing an inventory which can be used.
    renderInventoryList(list, "", held);
    expect(button().disabled).toBe(false);
  });
});

describe("renderInventoryList icons", () => {
  const held = holding({ [itemA]: stackOf(smallCount) });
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
    renderInventoryList(list, "", holding());

    expect(texts(list)).toEqual(["Empty"]);
  });

  it.each([true, false])(
    "lists a type none is held of if asked to: %s",
    showEmpty => {
      renderInventoryList(list, "", {
        items: { [itemA]: stackOf(smallCount) },
        types: [itemA, itemB],
        limits: { type: "perItem", maxPerItem: new Map(), showEmpty },
      });

      expect(texts(list)).toEqual([
        `${labelA} ${smallCount}`,
        ...(showEmpty ? [`${labelB} 0`] : []),
      ]);
    }
  );

  it("shows nothing for an emptied slot", () => {
    renderInventoryList(list, "", holding({ [itemA]: undefined }));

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
    renderInventoryList(list, "", holding({ [itemB]: stackOf(smallCount) }));
    const row = list.children[0];

    renderInventoryList(
      list,
      "",
      holding({ [itemB]: stackOf(smallCount + 1) })
    );

    expect(list.children[0]).toBe(row);
    expect(texts(list)).toEqual([`${labelB} ${smallCount + 1}`]);
  });

  it("adds rows for new items without touching existing ones", () => {
    renderInventoryList(list, "", holding({ [itemB]: stackOf(smallCount) }));
    const row = list.children[0];

    renderInventoryList(list, "", inventory);

    expect(list.children[1]).toBe(row);
    expect(texts(list)).toEqual(fullList);
  });

  it("replaces the placeholder once items arrive", () => {
    renderInventoryList(list, "", holding());
    renderInventoryList(list, "", inventory);

    expect(list.querySelector(".empty")).toBeNull();
    expect(list.children).toHaveLength(Object.keys(inventory.items).length);
  });
});

describe("inventoryTab render", () => {
  let list: HTMLUListElement;

  beforeEach(() => {
    document.body.replaceChildren();
    list = getElement<HTMLUListElement>("ul", addTestDialog());
  });

  it("shows the entity's live inventory", () => {
    const world = new World();
    const id = world.entities.spawn({
      position: [0, 0],
      inventory: { items: { [itemA]: stackOf(bigCount) } },
    });

    inventoryTab.render(world, id, id, 0);
    world.entities.get(id, "inventory").items[itemA] = stackOf(smallCount);
    inventoryTab.render(world, id, id, 0);

    expect(texts(list)).toEqual([`${labelA} ${smallCount}`]);
  });

  it.each([true, false])(
    "lets items be placed from the player's own inventory only: %s",
    own => {
      const world = new World();
      const itemType = itemWhich(true);
      const id = world.entities.spawn({
        inventory: { items: { [itemType]: enoughOf(itemType) } },
      });
      const playerId = own ? id : world.entities.spawn({ position: [0, 0] });

      inventoryTab.render(world, id, playerId, 0);

      expect(getElement<HTMLButtonElement>(".place", list).disabled).toBe(!own);
    }
  );

  it("is empty for an entity which is not there", () => {
    inventoryTab.render(new World(), unsafeEntityId(1), unsafeEntityId(1), 0);

    expect(texts(list)).toEqual(["Empty"]);
  });
});

describe("moving items between two inventories", () => {
  const targetId = unsafeEntityId(1);
  const playerId = unsafeEntityId(2);
  const held = 5;

  let element: HTMLDialogElement;
  let state: State;

  beforeEach(() => {
    document.body.replaceChildren();
    element = addTestDialog();
    state = {
      ...createSystemArgs(),
      playerId,
      dialog: createStateful<Dialog | null>({
        type: "process",
        entityId: targetId,
      }),
      send: vi.fn(),
    };
    state.world.entities.add(
      targetId,
      "inventory",
      holding({ [itemA]: stackOf(held) })
    );
    state.world.entities.add(
      playerId,
      "inventory",
      holding({ [itemB]: stackOf(held) })
    );
    inventoryTab.setup?.(state);
    inventoryTab.render(state.world, targetId, playerId, 0);
  });

  const listOf = (name: "shown" | "own") =>
    getElement<HTMLUListElement>(`ul.${name}`, element);
  const rowIn = (name: "shown" | "own") =>
    getElement<HTMLElement>("li", listOf(name));
  const own = () => getElement(".own-items", element);

  it("offers no moving of items to or from a readonly inventory", () => {
    state.world.entities.add(targetId, "inventory", {
      ...holding({ [itemA]: stackOf(held) }),
      readonly: true,
    });

    inventoryTab.render(state.world, targetId, playerId, 0);

    expect(own().hidden).toBe(true);
    expect(rowIn("shown").draggable).toBe(false);
  });

  // A drag's data, which jsdom has no stand-in for.
  const dragData = () => {
    const data = new Map<string, string>();
    return {
      get types() {
        return [...data.keys()];
      },
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
    };
  };
  const fire = (
    type: string,
    target: Node,
    dataTransfer = dragData(),
    keys: { ctrlKey?: boolean; shiftKey?: boolean } = {}
  ) => {
    const evt = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      ...keys,
    });
    Object.defineProperty(evt, "dataTransfer", { value: dataTransfer });
    target.dispatchEvent(evt);
    return evt;
  };
  const dragTo = (
    from: Node,
    to: Node,
    keys?: { ctrlKey?: boolean; shiftKey?: boolean }
  ) => {
    const data = dragData();
    fire("dragstart", from, data);
    fire("drop", to, data, keys);
  };
  const transfer = (
    direction: "give" | "take",
    itemType: ItemType,
    count: number
  ) => ({
    type: "taskAction",
    id: playerId,
    action: {
      type: "add",
      index: 0,
      tasks: [
        {
          type: "transferInventory",
          targetId,
          direction,
          items: [{ type: itemType, count }],
        },
      ],
    },
  });

  it("shows the player's own below another's, both draggable", () => {
    expect(own().hidden).toBe(false);
    expect(texts(listOf("own"))).toEqual([`${labelB} ${held}`]);
    expect(rowIn("shown").draggable).toBe(true);
    expect(rowIn("own").draggable).toBe(true);
  });

  it("shows just the one, which isn't dragged, for the player's own", () => {
    inventoryTab.render(state.world, playerId, playerId, 0);

    expect(own().hidden).toBe(true);
    expect(rowIn("shown").draggable).toBe(false);
  });

  it.each([
    ["the whole stack", {}, held],
    ["half with Shift", { shiftKey: true }, Math.ceil(held / 2)],
    ["one with Ctrl", { ctrlKey: true }, 1],
  ])("moves %s", (_name, keys, count) => {
    dragTo(rowIn("own"), rowIn("shown"), keys);

    expect(state.send).toHaveBeenCalledExactlyOnceWith(
      transfer("give", itemB, count)
    );
  });

  it("takes what is dragged into the player's own", () => {
    dragTo(rowIn("shown"), listOf("own"));

    expect(state.send).toHaveBeenCalledExactlyOnceWith(
      transfer("take", itemA, held)
    );
  });

  it("only takes drops from the other list", () => {
    const data = dragData();
    fire("dragstart", rowIn("own"), data);

    expect(fire("dragover", listOf("shown"), data).defaultPrevented).toBe(true);
    expect(fire("dragover", listOf("own"), data).defaultPrevented).toBe(false);
    expect(fire("dragover", own(), data).defaultPrevented).toBe(false);
  });

  it("moves nothing for a drop which isn't of an item into a list", () => {
    fire("drop", listOf("shown"));
    dragTo(rowIn("own"), own());
    dragTo(listOf("own"), listOf("shown"));
    // Dragging selected text comes from a text node, which is not an element.
    const text = document.createTextNode("text");
    rowIn("own").append(text);
    dragTo(text, listOf("shown"));
    dragTo(rowIn("shown"), text);
    // A drag can carry no data at all.
    for (const type of ["dragstart", "dragover", "drop"]) {
      rowIn("own").dispatchEvent(new Event(type, { bubbles: true }));
    }

    expect(state.send).not.toHaveBeenCalled();
  });

  it("moves nothing of a stack which has since gone", () => {
    state.world.entities.add(playerId, "inventory", holding());

    dragTo(rowIn("own"), listOf("shown"));

    expect(state.send).not.toHaveBeenCalled();
  });
});

describe("inventory dialog setup", () => {
  let element: HTMLDialogElement;
  let state: State;
  let open: Mock<(dialog: Dialog) => void>;

  beforeEach(() => {
    state = createSystemArgs();
    document.body.replaceChildren(
      toElement('<button id="inventory-btn"></button>')
    );
    element = addTestDialog();
    open = vi.fn<(dialog: Dialog) => void>();
    inventoryTab.setup?.(state);
    inventoryDialog.setup?.(state, open);
  });

  it("opens the player's inventory", () => {
    const playerId = unsafeEntityId(1);
    state.playerId = playerId;

    getElement("#inventory-btn").click();

    expect(open).toHaveBeenCalledExactlyOnceWith({
      type: "inventory",
      entityId: playerId,
    });
  });

  it("does nothing before the player is known", () => {
    getElement("#inventory-btn").click();

    expect(open).not.toHaveBeenCalled();
  });

  // A row of the open dialog's list, holding `id`.
  const listed = (id: ItemType) => {
    const list = getElement<HTMLUListElement>("ul", element);
    renderInventoryList(list, "", holding({ [id]: enoughOf(id) }));
    element.open = true;
    return getElement("li", list);
  };
  const clickOn = (target: Element) => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };

  it("has the player pick where to place an item, closing the dialog", () => {
    const entityId = unsafeEntityId(1);
    state.playerId = entityId;
    const itemType = itemWhich(true);

    clickOn(getElement(".place .px-icon", listed(itemType)));

    expect(state.picking.value).toEqual({
      type: "place",
      kind: placeables[itemType]?.kind,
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

  it("does not place an item which has stopped being placeable", () => {
    state.playerId = unsafeEntityId(1);
    const row = listed(itemWhich(false));
    // The button was enabled when the item could be placed.
    getElement<HTMLButtonElement>(".place", row).disabled = false;

    clickOn(getElement(".place .px-icon", row));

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

  it("has the player drop an item next, keeping the dialog open", () => {
    state.playerId = unsafeEntityId(1);
    const itemType = itemWhich(false);

    clickOn(getElement(".drop .px-icon", listed(itemType)));

    expect(state.send).toHaveBeenCalledExactlyOnceWith({
      type: "taskAction",
      id: state.playerId,
      action: {
        type: "add",
        index: 0,
        tasks: [
          { type: "dropInventory", items: [{ type: itemType, count: 1 }] },
        ],
      },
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
