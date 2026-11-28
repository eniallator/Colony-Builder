import {
  createItem,
  itemIds,
  unsafeEntityId,
  World,
  type EntityId,
  type Inventory,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement, toElement } from "niall-utils/ui";
import { Vector } from "vectyped";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

import { getAtlas, type Atlas, type AtlasSprite } from "../render/atlas.ts";
import type { State } from "../state.ts";
import { INITIAL_POINTER_DETAILS } from "./clickable.ts";
import {
  createInventoryRow,
  itemLabels,
  renderInventoryDialog,
  renderInventoryList,
  setupInventoryDialog,
} from "./inventory.ts";
import { Keyboard } from "./keyboard.ts";
import { Mouse } from "./mouse.ts";
import { createStateful } from "./types.ts";

vi.mock("../render/atlas.ts", () => ({ getAtlas: vi.fn() }));

const [itemA, itemB] = itemIds;
const labelA = itemLabels[itemA];
const labelB = itemLabels[itemB];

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

describe("createInventoryRow", () => {
  it("shows the icon, label and localised count", () => {
    const row = createInventoryRow(itemA, bigCount);

    expect(row.classList.contains("item")).toBe(true);
    expect(row.querySelector(".icon")).not.toBeNull();
    expect(row.querySelector(".label")?.textContent).toBe(labelA);
    expect(row.querySelector(".count")?.textContent).toBe(
      bigCount.toLocaleString()
    );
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
  const canvas = toElement("<canvas></canvas>");

  const run = (inventoryId?: EntityId, world = new World()) => {
    renderInventoryDialog({
      inventoryId,
      world,
      canvas,
      ctx: canvas.getContext("2d") ?? raise(new Error("No 2d context")),
      camera: { center: Vector.zero(2), zoom: 0 },
      time: { now: 1, start: 0, lastFrame: 0.99, delta: 0.01 },
      dt: 0.01,
      mouse: new Mouse(canvas),
      keyboard: new Keyboard(),
      pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
      send: vi.fn(),
    });
  };

  let dialog: HTMLDialogElement;

  beforeEach(() => {
    document.body.replaceChildren(
      toElement(
        '<dialog id="inventory-modal"><input class="search" /><ul></ul></dialog>'
      )
    );
    dialog = getElement<HTMLDialogElement>("#inventory-modal");
  });

  it("does nothing while the dialog is closed", () => {
    run();

    expect(getElement("ul", dialog).children).toHaveLength(0);
  });

  it("shows the inspected entity's live inventory while open", () => {
    const world = new World();
    // A dropped item, so the inventory starts with only what is put in it here.
    const id = createItem(
      world,
      { id: itemA, ...stackOf(bigCount) },
      Vector.zero(2)
    );
    dialog.open = true;

    run(id, world);
    world.entities.get(id, "inventory")[itemA] = stackOf(smallCount);
    run(id, world);

    expect(texts(getElement("ul", dialog))).toEqual([
      `${labelA} ${smallCount}`,
    ]);
  });

  it("is empty when no entity is being inspected", () => {
    dialog.open = true;

    run();

    expect(texts(getElement("ul", dialog))).toEqual(["Empty"]);
  });
});

describe("setupInventoryDialog", () => {
  let dialog: HTMLDialogElement;
  let search: HTMLInputElement;
  let showModal: Mock<() => void>;
  let close: Mock<() => void>;
  let state: Pick<State, "playerId" | "inventoryId">;

  beforeEach(() => {
    state = { playerId: unsafeEntityId(1) };
    document.body.replaceChildren(
      toElement('<button id="inventory-btn"></button>'),
      toElement(
        '<dialog id="inventory-modal"><input class="search" /><ul></ul></dialog>'
      )
    );
    dialog = getElement<HTMLDialogElement>("#inventory-modal");
    search = getElement<HTMLInputElement>(".search", dialog);
    showModal = vi.fn();
    close = vi.fn();
    dialog.showModal = showModal;
    dialog.close = close;
    setupInventoryDialog(state);
  });

  it("opens with a cleared search, inspecting the player", () => {
    search.value = "stale";

    getElement("#inventory-btn").click();

    expect(search.value).toBe("");
    expect(state.inventoryId).toBe(state.playerId);
    expect(showModal).toHaveBeenCalledOnce();
  });

  it("stops inspecting an entity once closed", () => {
    getElement("#inventory-btn").click();

    dialog.dispatchEvent(new Event("close"));

    expect(state.inventoryId).toBeUndefined();
  });

  it("closes when the backdrop is clicked", () => {
    dialog.click();

    expect(close).toHaveBeenCalledOnce();
  });

  it("stays open when the content is clicked", () => {
    search.click();

    expect(close).not.toHaveBeenCalled();
  });
});
