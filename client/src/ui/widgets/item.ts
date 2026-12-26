import type { Item, ItemType } from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";

import { getClientConfig } from "../../config/index.ts";
import { getAtlas } from "../../render/atlas.ts";

// Markup for an amount of an item, as `Nx [icon] Name`.
export const amountOf = ({ type, count }: Item): string =>
  `<span class="count">${count}x</span>
   <span class="icon"></span>
   <span class="label">${getClientConfig().localisation.items[type]}</span>`;

/**
 * Shows the item's atlas sprite in the `.icon` inside `container`, by
 * offsetting the sheet (the icon's CSS background) to its cell, and tints the
 * container with the sprite's colour. The atlas loads lazily, so this is
 * retried on every update until it succeeds.
 */
export const paintItemIcon = (container: HTMLElement, type: ItemType): void => {
  const icon = getElement(".icon", container);
  if (icon.dataset["painted"] != null) return;

  const atlas = getAtlas();
  const sprite = atlas?.sprites.get(`item_${type}`);
  const cell = sprite?.cells.at(0);
  if (atlas == null || sprite == null || cell == null) return;

  const { tileSize, sheet } = atlas;
  const { baseUrl } = getClientConfig().textures;
  icon.style.setProperty("--atlas-url", `url("${baseUrl}atlas.png")`);
  icon.style.setProperty("--cell-x", `${cell[0]}`);
  icon.style.setProperty("--cell-y", `${cell[1]}`);
  icon.style.setProperty("--sheet-cols", `${sheet.width / tileSize}`);
  icon.style.setProperty("--sheet-rows", `${sheet.height / tileSize}`);
  icon.dataset["painted"] = "";
  container.style.setProperty("--item-color", sprite.colour);
};
