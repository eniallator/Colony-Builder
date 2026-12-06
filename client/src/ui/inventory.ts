import {
  getDataConfig,
  itemTypes,
  type Inventory,
  type ItemType,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { mapFilter } from "niall-utils/functional";
import { addListener, getElement, toElement } from "niall-utils/ui";

import type { State } from "../state.ts";
import type { DialogConfig, DialogTab } from "./dialog.ts";
import { itemLabels, paintItemIcon } from "./item.ts";
import { reconcileRows, setText } from "./rows.ts";

/**
 * Sets up a row's button for placing its item, `count` of which are held. It is
 * disabled when that isn't on offer, and marked `short` (keeping its reticle,
 * and saying what's missing) when all it needs is more of the item.
 */
const updatePlaceButton = (
  button: HTMLButtonElement,
  tpe: ItemType,
  count: number,
  readOnly: boolean
) => {
  const offered = readOnly
    ? undefined
    : getDataConfig().placing.placeables.get(tpe);
  const missing = offered != null ? Math.max(0, offered.cost - count) : 0;

  button.disabled = offered == null || missing > 0;
  button.classList.toggle("short", missing > 0);
  button.dataset["tip"] =
    offered == null
      ? "Place"
      : missing > 0
        ? `Need ${missing} more ${itemLabels[tpe]} to place a ${offered.type}`
        : `Place ${offered.type}`;
};

/**
 * Reconciles the list's rows with the inventory, mirroring
 * `EntityStore.applySnapshot`. Every row is grouped with buttons to place and to
 * drop its item. Where one isn't on offer it shows as a grey spot, which keeps
 * the counts in line; nothing can be placed or dropped from a read only one.
 */
export const renderInventoryList = (
  list: HTMLUListElement,
  search: string,
  inventory: Inventory = {},
  readOnly: boolean = false
) => {
  const query = search.trim().toLowerCase();
  const held = mapFilter(typedKeys(inventory), tpe => {
    const value = inventory[tpe];
    return value != null ? tuple(tpe, value) : null;
  });
  const matches = held.filter(([tpe]) =>
    itemLabels[tpe].toLowerCase().includes(query)
  );

  reconcileRows(
    list,
    matches,
    held.length > 0 ? "No matching items" : "Empty",
    tpe =>
      toElement(
        `<li class="item">
          <div class="item-body">
            <span class="icon"></span>
            <span class="label">${itemLabels[tpe]}</span>
            <span class="count"></span>
          </div>
          <button type="button" class="place" aria-label="Place ${itemLabels[tpe]}">
            <span class="px-icon"></span>
          </button>
          <button type="button" class="drop" data-tip="Drop one" aria-label="Drop ${itemLabels[tpe]}">
            <span class="px-icon"></span>
          </button>
        </li>`
      ),
    (row, tpe, { count }) => {
      paintItemIcon(row, tpe);
      setText(getElement(".count", row), count.toLocaleString());
      // Rows outlast the inventory shown, so this is set every time.
      updatePlaceButton(
        getElement<HTMLButtonElement>(".place", row),
        tpe,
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
    search: getElement<HTMLInputElement>(".search", section),
    list: getElement<HTMLUListElement>("ul", section),
  };
};

/** The entity's inventory, which can be searched. */
export const inventoryTab: DialogTab = {
  id: "inventory",
  label: "Inventory",
  html: `<input
      class="search"
      type="search"
      placeholder="Search items"
      aria-label="Search items"
      autocomplete="off"
      autofocus
    />
    <ul></ul>`,

  render: (world, id, isOwn) => {
    const { search, list } = getInventoryElements();
    renderInventoryList(
      list,
      search.value,
      world.entities.optGet(id, "inventory"),
      !isOwn
    );
  },

  setup: (state: State) => {
    const { list } = getInventoryElements();

    addListener(list, "click", ({ target }) => {
      const button =
        target instanceof Element ? target.closest("button:enabled") : null;
      const key = button?.closest("li")?.dataset["key"];
      const itemType = itemTypes.find(tpe => tpe === key);
      const { playerId: entityId } = state;
      if (itemType == null || entityId == null) return;

      // Dropped at the player's feet, so the dialog can stay open for more.
      if (button?.matches(".drop") === true) {
        state.send({ type: "dropItem", itemType });
        return;
      }

      state.picking.setValue({ type: "placeItem", itemType, entityId });
      // Out of the way, to show the world to place it in.
      getElement<HTMLDialogElement>("#dialog").close();
    });
  },
};

/** The player's own inventory, opened from the page. */
export const inventoryDialog: DialogConfig = {
  tabs: [inventoryTab],
  setup: (state, open) => {
    addListener(getElement("#inventory-btn"), "click", () => {
      const { playerId: entityId } = state;
      if (entityId != null) open({ type: "inventory", entityId });
    });
  },
};
