import type { Item } from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { addListener, getElement, toElement } from "niall-utils/ui";
import { valueParser } from "seriform";

import { getClientConfig } from "../../config/index.ts";
import { requestAtlas } from "../../render/atlas.ts";
import { paintItemIcon } from "../widgets/item.ts";

const inputOf = (row: Element): HTMLInputElement =>
  getElement<HTMLInputElement>("input", row);

/**
 * A row of a list of items, shown as an inventory shows one, with a count to
 * fill in. Which item it is comes from the list's default for the row.
 */
export const itemCountParser = (max: number) =>
  valueParser<Item>(({ onChange, getValue, externalCfg }) => {
    const given = externalCfg ?? raise(new Error("A row needs a default item"));
    const { type } = given.default;
    const read = (row: Element): Item => ({
      type,
      count: Number(inputOf(row).value),
    });

    return {
      html: (_id, query) => {
        const count = query ?? (given.initial ?? given.default).count;
        const row = toElement(`
          <label class="item-body" data-item="${type}">
            <span class="icon"></span>
            <span class="label">${getClientConfig().localisation.items[type]}</span>
            <input type="number" min="0" max="${max}" value="${Number(count)}">
          </label>`);
        addListener(inputOf(row), "change", () => {
          onChange(read(row));
        });
        void requestAtlas().then(() => {
          paintItemIcon(row, type);
        });
        return row;
      },
      getValue: read,
      updateValue: row => {
        inputOf(row).value = `${getValue().count}`;
      },
      serialise: () => `${getValue().count}`,
    };
  });
