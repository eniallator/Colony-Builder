import {
  itemIds,
  placeables,
  TEXTURE_BASE_URL,
  type EntityId,
  type Inventory,
  type ItemId,
  type World,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { mapFilter } from "niall-utils/functional";
import { addListener, getElement, toElement } from "niall-utils/ui";

import { getAtlas } from "../render/atlas.ts";
import type { State } from "../state.ts";
import { openDialog, reconcileRows, setText, type Dialog } from "./dialog.ts";
import type { Stateful } from "./types.ts";

export const itemLabels: Record<ItemId, string> = {
  iron_ore: "Iron Ore",
  copper_ore: "Copper Ore",
  log: "Log",
  cactus: "Cactus",
  mushroom: "Mushroom",
  fibre: "Fibre",
  robot: "Robot",
};

/**
 * Every row is grouped with a button to place its item. It is disabled (and
 * shown as a grey spot, which keeps the counts in line) when that isn't on
 * offer; see `renderInventoryList`.
 */
export const createInventoryRow = (id: ItemId, count: number) =>
  toElement(
    `<li class="item">
      <div class="item-body">
        <span class="icon"></span>
        <span class="label">${itemLabels[id]}</span>
        <span class="count">${count.toLocaleString()}</span>
      </div>
      <button type="button" class="place" title="Place" aria-label="Place ${itemLabels[id]}">
        <span class="px-icon"></span>
      </button>
    </li>`
  );

/**
 * Shows the item's atlas sprite by offsetting the sheet (the icon's CSS
 * background) to its cell, and tints the row with the sprite's colour. The
 * atlas loads lazily, so this is retried on every update until it succeeds.
 */
const paintInventoryIcon = (row: HTMLElement, id: ItemId) => {
  const icon = getElement(".icon", row);
  if (icon.dataset["painted"] != null) return;

  const atlas = getAtlas();
  const sprite = atlas?.sprites.get(`item_${id}`);
  const cell = sprite?.cells.at(0);
  if (atlas == null || sprite == null || cell == null) return;

  const { tileSize, sheet } = atlas;
  icon.style.setProperty("--atlas-url", `url("${TEXTURE_BASE_URL}atlas.png")`);
  icon.style.setProperty("--cell-x", `${cell[0]}`);
  icon.style.setProperty("--cell-y", `${cell[1]}`);
  icon.style.setProperty("--sheet-cols", `${sheet.width / tileSize}`);
  icon.style.setProperty("--sheet-rows", `${sheet.height / tileSize}`);
  icon.dataset["painted"] = "";
  row.style.setProperty("--item-color", sprite.colour);
};

/**
 * Reconciles the list's rows with the inventory, mirroring
 * `EntityStore.applySnapshot`. Nothing can be placed from a read only one.
 */
export const renderInventoryList = (
  list: HTMLUListElement,
  search: string,
  inventory: Inventory = {},
  readOnly: boolean = false
) => {
  const query = search.trim().toLowerCase();
  const held = mapFilter(typedKeys(inventory), id => {
    const value = inventory[id];
    return value != null ? tuple(id, value) : null;
  });
  const matches = held.filter(([id]) =>
    itemLabels[id].toLowerCase().includes(query)
  );

  reconcileRows(
    list,
    matches,
    held.length > 0 ? "No matching items" : "Empty",
    (id, { count }) => createInventoryRow(id, count),
    (row, id, { count }) => {
      paintInventoryIcon(row, id);
      setText(getElement(".count", row), count.toLocaleString());
      // Rows outlast the inventory shown, so this is set every time.
      getElement<HTMLButtonElement>(".place", row).disabled =
        readOnly || placeables[id] == null;
    }
  );
};

const getInventoryElements = () => {
  const section = getElement('#dialog [data-dialog="inventory"]');
  return {
    search: getElement<HTMLInputElement>(".search", section),
    list: getElement<HTMLUListElement>("ul", section),
  };
};

/** Shows the entity's live inventory, filtered by the search. */
export const renderInventoryDialog = (
  world: World,
  id: EntityId,
  readOnly: boolean
) => {
  const { search, list } = getInventoryElements();
  renderInventoryList(
    list,
    search.value,
    world.entities.optGet(id, "inventory"),
    readOnly
  );
};

/** Opens the dialog on the entity's inventory, with a cleared search. */
export const openInventory = (
  dialog: Stateful<Dialog | null>,
  entityId: EntityId
) => {
  getInventoryElements().search.value = "";
  openDialog(dialog, { type: "inventory", entityId });
};

export const setupInventoryDialog = (
  state: Pick<State, "playerId" | "dialog" | "picking">
) => {
  const { list } = getInventoryElements();

  addListener(getElement("#inventory-btn"), "click", () => {
    if (state.playerId != null) openInventory(state.dialog, state.playerId);
  });

  addListener(list, "click", ({ target }) => {
    const button =
      target instanceof Element ? target.closest(".place:enabled") : null;
    const key = button?.closest("li")?.dataset["key"];
    const itemId = itemIds.find(id => id === key);
    const { playerId: entityId } = state;
    if (itemId == null || entityId == null) return;

    state.picking.setValue({ type: "placeItem", itemId, entityId });
    // Out of the way, to show the world to place it in.
    getElement<HTMLDialogElement>("#dialog").close();
  });
};
