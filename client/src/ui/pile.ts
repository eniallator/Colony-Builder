import {
  getDataConfig,
  getRecipe,
  type EntityId,
  type Recipe,
  type World,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { addListener, getElement, toElement } from "niall-utils/ui";

import type { State } from "../state.ts";
import type { DialogConfig, DialogTab } from "./dialog.ts";
import { inventoryTab } from "./inventory.ts";
import { amountOf, itemLabels, paintItemIcon } from "./item.ts";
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
 * as chips beneath. Those the processor and player have the materials for come
 * first. The one chosen is marked, and so is each material the processor holds.
 * A chip moves its material in, if the player has enough. A recipe can't be
 * swapped while work is under way.
 */
const renderRecipes = (
  world: World,
  id: EntityId,
  playerId: EntityId | undefined
) => {
  const process = world.entities.optGet(id, "process");
  // The pile has gone.
  if (process == null) {
    getElement<HTMLDialogElement>("#dialog").close();
    return;
  }

  const held = world.entities.optGet(id, "inventory") ?? {};
  const { list, end } = getRecipeElements();
  const own =
    (playerId != null
      ? world.entities.optGet(playerId, "inventory")
      : undefined) ?? {};
  const type = world.entities.get(id, "type");
  const { processors } = getDataConfig().processing;
  const isReady = ({ inputs }: Recipe) =>
    inputs.every(
      ({ type: tpe, count }) =>
        (held[tpe]?.count ?? 0) + (own[tpe]?.count ?? 0) >= count
    );
  reconcileRows(
    list,
    [...(processors.get(type)?.recipes ?? [])]
      .map(recipe => tuple(recipe, getRecipe(recipe)))
      .toSorted(([, a], [, b]) => Number(isReady(b)) - Number(isReady(a))),
    "No recipes",
    (_recipe, { inputs, outputs: [output] }) =>
      toElement(
        `<li class="item recipe">
          <div class="item-body">
            <button type="button" class="choose">
              <span class="made">${amountOf(output)}</span>
            </button>
            <span class="chips">${inputs
              .map(
                input =>
                  `<button type="button" class="chip" data-item="${input.type}">${amountOf(input)}</button>`
              )
              .join("")}</span>
          </div>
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
        const chip = getElement<HTMLButtonElement>(
          `.chip[data-item="${input.type}"]`,
          row
        );
        paintItemIcon(chip, input.type);
        const inside = held[input.type]?.count ?? 0;
        const missing = Math.max(
          0,
          input.count - (own[input.type]?.count ?? 0)
        );
        chip.classList.toggle("met", inside >= input.count);
        chip.disabled = missing > 0;
        const label = itemLabels[input.type];
        const tip =
          missing > 0
            ? `Need ${missing} more ${label}`
            : `Move ${input.count} ${label} in`;
        chip.dataset["tip"] = `${tip}. The ${type} holds ${inside}`;
      }
    }
  );
  end.disabled = process.type === "idle";
  setText(end, process.type === "active" ? "Stop" : "Clear");
};

/** Sends the recipe chosen, materials moved in, and the ending of work. */
const setupRecipes = (state: State): void => {
  const { dialog, send } = state;
  const { list, end } = getRecipeElements();

  addListener(list, "click", ({ target }) => {
    const processor = dialog.value?.entityId;
    const button =
      target instanceof Element
        ? target.closest<HTMLButtonElement>("button:enabled")
        : null;
    const key = button?.closest("li")?.dataset["key"];
    const recipe = getDataConfig()
      .processing.processors.values()
      .flatMap(({ recipes }) => recipes)
      .find(id => `${id}` === key);
    if (processor == null || recipe == null) return;

    const input = getRecipe(recipe).inputs.find(
      ({ type }) => type === button?.dataset["item"]
    );
    const { playerId } = state;
    if (input == null) {
      send({ type: "chooseRecipe", processor, recipe });
    } else if (playerId != null) {
      send({
        type: "addTasks",
        id: playerId,
        index: 0,
        tasks: [
          {
            type: "transferInventory",
            targetId: processor,
            direction: "give",
            items: [input],
          },
        ],
      });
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
  render: renderRecipes,
  setup: setupRecipes,
};

export const pileDialog: DialogConfig = { tabs: [recipesTab, inventoryTab] };
