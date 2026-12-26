import {
  getWorldConfig,
  itemTypes,
  type Inventory,
  type ItemType,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { mapFilter } from "niall-utils/functional";
import { addListener, getElement, toElement } from "niall-utils/ui";

import { getClientConfig, placedName } from "../../../config/index.ts";
import type { State } from "../../../state.ts";
import { paintItemIcon } from "../../widgets/item.ts";
import { reconcileRows, setText } from "../../widgets/rows.ts";
import type { DialogConfig, DialogTab } from "../dialog.ts";
import { buildTab } from "./build.ts";

/**
 * Sets up a row's button for placing its item, `count` of which are held. It is
 * disabled when that isn't on offer, and marked `short` (keeping its reticle,
 * and saying what's missing) when all it needs is more of the item.
 */
const updatePlaceButton = (
  button: HTMLButtonElement,
  type: ItemType,
  count: number,
  readOnly: boolean
) => {
  const { placing } = getWorldConfig();
  const { localisation } = getClientConfig();
  const placeable = readOnly ? undefined : placing.placeables[type];
  const item = localisation.items[type];
  const missing = placeable != null ? Math.max(0, placeable.cost - count) : 0;

  button.disabled = placeable == null || missing > 0;
  button.classList.toggle("short", missing > 0);
  button.dataset["tip"] =
    placeable == null
      ? "Place"
      : missing > 0
        ? `Need ${missing} more ${item} to place a ${placedName(placeable.kind)}`
        : `Place ${placedName(placeable.kind)}`;
};

/**
 * Reconciles the list's rows with the inventory. Every row is grouped with
 * buttons to place and to drop its item. Where one isn't on offer it shows as a grey spot, which keeps
 * the counts in line; nothing can be placed or dropped from a read only one.
 */
export const renderInventoryList = (
  list: HTMLUListElement,
  search: string,
  { items, types, limits }: Inventory = { items: {} },
  readOnly: boolean = false
) => {
  const names = getClientConfig().localisation.items;
  const query = search.trim().toLowerCase();
  const empty =
    limits?.type === "perItem" && limits.showEmpty === true
      ? { count: 0 }
      : null;
  const listed = empty != null ? types : undefined;
  const held = mapFilter(listed ?? typedKeys(items), type => {
    const value = items[type] ?? empty;
    return value != null ? tuple(type, value) : null;
  });
  const matches = held.filter(([type]) =>
    names[type].toLowerCase().includes(query)
  );

  reconcileRows(
    list,
    matches,
    held.length > 0 ? "No matching items" : "Empty",
    type =>
      toElement(`
        <li class="item">
          <div class="item-body">
            <span class="icon"></span>
            <span class="label">${names[type]}</span>
            <span class="count"></span>
          </div>
          <button type="button" class="place" aria-label="Place ${names[type]}">
            <span class="px-icon"></span>
          </button>
          <button type="button" class="drop" data-tip="Drop one" aria-label="Drop ${names[type]}">
            <span class="px-icon"></span>
          </button>
        </li>`),
    (row, type, { count }) => {
      paintItemIcon(row, type);
      setText(getElement(".count", row), count.toLocaleString());
      // Rows outlast the inventory shown, so this is set every time.
      updatePlaceButton(
        getElement<HTMLButtonElement>(".place", row),
        type,
        count,
        readOnly
      );
      getElement<HTMLButtonElement>(".drop", row).disabled = readOnly;
    }
  );
};

const getInventoryElements = () => {
  const section = getElement('#dialog section[data-tab="inventory"]');
  return {
    section,
    search: getElement<HTMLInputElement>(".search", section),
    shown: getElement<HTMLUListElement>("ul.shown", section),
    own: getElement(".own-items", section),
    ownList: getElement<HTMLUListElement>("ul.own", section),
  };
};

/**
 * The entity's inventory, which can be searched. Another's has the player's own
 * below it, and items are dragged between the two.
 */
export const inventoryTab: DialogTab = {
  id: "inventory",
  label: "Inventory",
  html: `
    <input
      class="search"
      type="search"
      placeholder="Search items"
      aria-label="Search items"
      autocomplete="off"
      autofocus
    />
    <ul class="shown"></ul>
    <div class="own-items" hidden>
      <h3>Your inventory</h3>
      <ul class="own"></ul>
    </div>`,

  render: (world, id, playerId) => {
    const { search, shown, own, ownList } = getInventoryElements();
    const isOwn = id === playerId;
    renderInventoryList(
      shown,
      search.value,
      world.entities.optGet(id, "inventory"),
      !isOwn
    );

    const shownInventory = world.entities.optGet(id, "inventory");
    // Nothing can be moved to or from a readonly inventory.
    const viewer =
      isOwn || shownInventory?.readonly === true ? undefined : playerId;
    own.hidden = viewer == null;
    if (viewer != null) {
      renderInventoryList(
        ownList,
        search.value,
        world.entities.optGet(viewer, "inventory")
      );
    }

    for (const list of [shown, ownList]) {
      for (const row of list.querySelectorAll<HTMLElement>("li[data-key]")) {
        row.draggable = viewer != null;
      }
    }
  },

  setup: (state: State) => {
    const { section, shown, ownList } = getInventoryElements();

    // Which way items go when dragged into the list `target` is in.
    const directionInto = (target: EventTarget | null) => {
      const list = target instanceof Element ? target.closest("ul") : null;
      return list === shown ? "give" : list === ownList ? "take" : null;
    };

    addListener(section, "dragstart", ({ target, dataTransfer }) => {
      const row = target instanceof Element ? target.closest("li") : null;
      const key = row?.dataset["key"];
      // The data's type says which way it goes, which dragging over can read.
      const direction = row?.parentElement === ownList ? "give" : "take";
      if (key != null) {
        dataTransfer?.setData(`application/x-item-${direction}`, key);
      }
    });
    // A drop is only allowed where dragging over has its default prevented.
    addListener(section, "dragover", evt => {
      const type = `application/x-item-${directionInto(evt.target)}`;
      if (evt.dataTransfer?.types.includes(type) === true) evt.preventDefault();
    });
    addListener(section, "drop", evt => {
      const direction = directionInto(evt.target);
      const key = evt.dataTransfer?.getData(`application/x-item-${direction}`);
      const itemType = itemTypes.find(type => type === key);
      const targetId = state.dialog.value?.entityId;
      const { playerId } = state;
      if (
        direction == null ||
        itemType == null ||
        targetId == null ||
        playerId == null
      ) {
        return;
      }

      evt.preventDefault();
      const from = direction === "give" ? playerId : targetId;
      const held = state.world.entities.optGet(from, "inventory")?.items[
        itemType
      ];
      if (held == null) return;

      // The whole stack, half of it with Shift, or one with Ctrl.
      const count = evt.ctrlKey
        ? 1
        : evt.shiftKey
          ? Math.ceil(held.count / 2)
          : held.count;
      state.send({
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
    });

    addListener(section, "click", ({ target }) => {
      const button =
        target instanceof Element ? target.closest("button:enabled") : null;
      const key = button?.closest("li")?.dataset["key"];
      const itemType = itemTypes.find(type => type === key);
      const { playerId: entityId } = state;
      if (itemType == null || entityId == null) return;

      // Dropped at the player's feet, so the dialog can stay open for more.
      if (button?.matches(".drop") === true) {
        state.send({
          type: "taskAction",
          id: entityId,
          action: {
            type: "add",
            index: 0,
            tasks: [
              { type: "dropInventory", items: [{ type: itemType, count: 1 }] },
            ],
          },
        });
        return;
      }

      const placeable = getWorldConfig().placing.placeables[itemType];
      if (placeable == null) return;

      state.picking.setValue({
        type: "place",
        kind: placeable.kind,
        entityId,
      });
      // Out of the way, to show the world to place it in.
      getElement<HTMLDialogElement>("#dialog").close();
    });
  },
};

// The player's own inventory, opened from the page, and what they can build.
export const inventoryDialog: DialogConfig = {
  tabs: [inventoryTab, buildTab],
  setup: (state, open) => {
    addListener(getElement("#inventory-btn"), "click", () => {
      const { playerId: entityId } = state;
      if (entityId != null) open({ type: "inventory", entityId });
    });
  },
};
