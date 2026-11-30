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
import { openDialog, reconcileRows, setText } from "./dialog.ts";

export const itemLabels: Record<ItemId, string> = {
  iron_ore: "Iron Ore",
  copper_ore: "Copper Ore",
  log: "Log",
  cactus: "Cactus",
  mushroom: "Mushroom",
  fibre: "Fibre",
  robot: "Robot",
  rock: "Rock",
  twine: "Twine",
  split_logs: "Split Logs",
  planks: "Planks",
  mallet: "Mallet",
};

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
 * Sets up a row's button for placing its item, `count` of which are held. It is
 * disabled when that isn't on offer, and marked `short` (keeping its reticle,
 * and saying what's missing) when all it needs is more of the item.
 */
const updatePlaceButton = (
  button: HTMLButtonElement,
  id: ItemId,
  count: number,
  readOnly: boolean
) => {
  const offered = readOnly ? undefined : placeables[id];
  const missing = offered != null ? Math.max(0, offered.cost - count) : 0;

  button.disabled = offered == null || missing > 0;
  button.classList.toggle("short", missing > 0);
  button.title =
    offered == null
      ? "Place"
      : missing > 0
        ? `Need ${missing} more ${itemLabels[id]} to place a ${offered.type}`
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
    id =>
      toElement(
        `<li class="item">
          <div class="item-body">
            <span class="icon"></span>
            <span class="label">${itemLabels[id]}</span>
            <span class="count"></span>
          </div>
          <button type="button" class="place" aria-label="Place ${itemLabels[id]}">
            <span class="px-icon"></span>
          </button>
          <button type="button" class="drop" title="Drop one" aria-label="Drop ${itemLabels[id]}">
            <span class="px-icon"></span>
          </button>
        </li>`
      ),
    (row, id, { count }) => {
      paintInventoryIcon(row, id);
      setText(getElement(".count", row), count.toLocaleString());
      // Rows outlast the inventory shown, so this is set every time.
      updatePlaceButton(
        getElement<HTMLButtonElement>(".place", row),
        id,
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

export const setupInventoryDialog = (
  state: Pick<State, "playerId" | "dialog" | "picking" | "send">
) => {
  const { list } = getInventoryElements();

  addListener(getElement("#inventory-btn"), "click", () => {
    const { playerId: entityId } = state;
    if (entityId != null) {
      openDialog(state.dialog, { type: "inventory", entityId });
    }
  });

  addListener(list, "click", ({ target }) => {
    const button =
      target instanceof Element ? target.closest("button:enabled") : null;
    const key = button?.closest("li")?.dataset["key"];
    const itemId = itemIds.find(id => id === key);
    const { playerId: entityId } = state;
    if (itemId == null || entityId == null) return;

    // Dropped at the player's feet, so the dialog can stay open for more.
    if (button?.matches(".drop") === true) {
      state.send({ type: "dropItem", itemId });
      return;
    }

    state.picking.setValue({ type: "placeItem", itemId, entityId });
    // Out of the way, to show the world to place it in.
    getElement<HTMLDialogElement>("#dialog").close();
  });
};
