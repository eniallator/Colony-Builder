import {
  getDataConfig,
  getRecipe,
  type EntityId,
  type World,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { addListener, getElement, toElement } from "niall-utils/ui";

import type { State } from "../state.ts";
import type { DialogConfig, DialogTab } from "./dialog.ts";
import { inventoryTab } from "./inventory.ts";
import { amountOf, paintItemIcon } from "./item.ts";
import { reconcileRows, setText } from "./rows.ts";

const getRecipeElements = () => {
  const section = getElement('#dialog section[data-tab="recipes"]');
  return {
    list: getElement<HTMLUListElement>("ul", section),
    end: getElement<HTMLButtonElement>(".end-process", section),
  };
};

/**
 * Shows the recipes of the processor, each by what it makes, with what it takes
 * as chips beneath. The one chosen is marked, and so is each material held. A
 * recipe can't be swapped while work is under way.
 */
const renderRecipes = (world: World, id: EntityId) => {
  const process = world.entities.optGet(id, "process");
  // The pile has gone.
  if (process == null) {
    getElement<HTMLDialogElement>("#dialog").close();
    return;
  }

  const held = world.entities.optGet(id, "inventory") ?? {};
  const { list, end } = getRecipeElements();
  const { processors } = getDataConfig().processing;
  const available =
    processors.get(world.entities.get(id, "type"))?.recipes ?? [];
  reconcileRows(
    list,
    [...available].map(recipe => tuple(recipe, getRecipe(recipe))),
    "No recipes",
    (_recipe, { inputs, outputs: [output] }) =>
      toElement(
        `<li class="item recipe">
          <button type="button" class="item-body choose">
            <span class="made">${amountOf(output)}</span>
            <span class="chips">${inputs
              .map(
                input =>
                  `<span class="chip" data-item="${input.type}">${amountOf(input)}</span>`
              )
              .join("")}</span>
          </button>
        </li>`
      ),
    (row, recipe, { inputs, outputs: [output] }) => {
      // The row is tinted by what it makes, which its first icon shows.
      paintItemIcon(row, output.type);
      const button = getElement<HTMLButtonElement>(".choose", row);
      button.setAttribute(
        "aria-pressed",
        `${process.type !== "idle" && process.recipe === recipe}`
      );
      button.disabled = process.type === "active";

      for (const input of inputs) {
        const chip = getElement(`.chip[data-item="${input.type}"]`, row);
        paintItemIcon(chip, input.type);
        chip.classList.toggle(
          "met",
          (held[input.type]?.count ?? 0) >= input.count
        );
      }
    }
  );
  end.disabled = process.type === "idle";
  setText(end, process.type === "active" ? "Stop" : "Clear");
};

/** Sends the recipe chosen, and the ending of work. */
const setupRecipes = ({ dialog, send }: State): void => {
  const { list, end } = getRecipeElements();

  addListener(list, "click", ({ target }) => {
    const processor = dialog.value?.entityId;
    const button =
      target instanceof Element ? target.closest("button:enabled") : null;
    const key = button?.closest("li")?.dataset["key"];
    const recipe = getDataConfig()
      .processing.processors.values()
      .flatMap(({ recipes }) => recipes)
      .find(id => `${id}` === key);
    if (processor != null && recipe != null) {
      send({ type: "chooseRecipe", processor, recipe });
    }
  });

  addListener(end, "click", () => {
    const processor = dialog.value?.entityId;
    if (processor != null) send({ type: "endProcess", processor });
  });
};

/** What a processor can make, and which of it is chosen. */
export const recipesTab: DialogTab = {
  id: "recipes",
  label: "Recipes",
  html: `<ul></ul>
    <div class="recipe-controls">
      <button type="button" class="end-process">Clear</button>
    </div>`,
  render: (world, id) => {
    renderRecipes(world, id);
  },
  setup: setupRecipes,
};

export const pileDialog: DialogConfig = { tabs: [recipesTab, inventoryTab] };
