import {
  getRecipe,
  getWorldConfig,
  isActiveProcess,
  itemTypes,
  plantTypes,
  progressOf,
  type EntityId,
  type ProcessAction,
  type Recipe,
  type World,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { addListener, getElement, toElement } from "niall-utils/ui";

import { getClientConfig } from "../../../config/index.ts";
import type { State } from "../../../state.ts";
import { amountOf, paintItemIcon } from "../../widgets/item.ts";
import { reconcileRows, setText } from "../../widgets/rows.ts";
import type { DialogConfig, DialogTab } from "../dialog.ts";
import { inventoryTab } from "./inventory.ts";

const getRecipeElements = () => {
  const section = getElement('#dialog section[data-tab="recipes"]');
  return {
    list: getElement<HTMLUListElement>("ul", section),
    end: getElement<HTMLButtonElement>(".end-process", section),
    progress: getElement<HTMLProgressElement>("progress", section),
  };
};

/**
 * Shows the recipes of the processor, each by what it makes, with what it takes
 * as chips beneath. Those the processor and player have the materials for come
 * first. The one chosen is marked, and so is each material the processor holds.
 * A chip moves its material in, if the player has enough. A recipe can't be
 * swapped while work is under way, or while it is being taken apart, when what
 * was under way is still what's shown.
 */
const renderRecipes = (
  world: World,
  id: EntityId,
  playerId: EntityId | undefined,
  now: number
) => {
  const process = world.entities.optGet(id, "process");
  // The pile has gone.
  if (process == null) {
    getElement<HTMLDialogElement>("#dialog").close();
    return;
  }

  const held = world.entities.optGet(id, "inventory")?.items ?? {};
  const { list, end, progress } = getRecipeElements();
  const dismantling = process.type === "dismantling";
  const working = process.type === "dismantling" ? process.previous : process;
  const worked =
    process.type === "dismantling" || isActiveProcess(process)
      ? progressOf(process, now)
      : undefined;
  progress.classList.toggle("idle", worked == null);
  progress.value = worked ?? 0;
  const own =
    (playerId != null
      ? world.entities.optGet(playerId, "inventory")?.items
      : undefined) ?? {};
  const type = world.entities.get(id, "type");
  const { processing } = getWorldConfig();
  const { localisation } = getClientConfig();
  // A site has the one thing to make: itself.
  const result = world.entities.optGet(id, "result");
  const built = result != null ? localisation.entities[result.type] : undefined;
  end.hidden = result != null;
  end.disabled = working.type === "idle" || dismantling;
  setText(end, isActiveProcess(working) ? "Stop" : "Clear");

  // A farm offers its plants in place of recipes.
  if (type === "farm") {
    const grown = working.type === "farming" ? working.plant : undefined;
    reconcileRows(
      list,
      plantTypes.flatMap(plant => {
        // A plant is shown as its first drop.
        const drop = getWorldConfig().drops.structures[plant]?.[0];
        return drop != null ? [tuple(plant, drop)] : [];
      }),
      "No plants",
      plant =>
        toElement(
          `<li class="item recipe">
            <div class="item-body">
              <button type="button" class="choose">
                <span class="made">
                  <span class="icon"></span>
                  <span class="label">${localisation.structures[plant]}</span>
                </span>
              </button>
            </div>
          </li>`
        ),
      (row, plant, drop) => {
        paintItemIcon(row, drop.type);
        const button = getElement<HTMLButtonElement>(".choose", row);
        button.setAttribute("aria-pressed", `${grown === plant}`);
        button.disabled = dismantling;
      }
    );
    return;
  }

  const chosen =
    working.type === "queued" || working.type === "crafting"
      ? working.recipe
      : undefined;
  const offered =
    result != null && chosen != null
      ? [chosen]
      : (processing.processors[type]?.recipes ?? []);
  const isReady = ({ inputs }: Recipe) =>
    inputs.every(
      ({ type, count }) =>
        (held[type]?.count ?? 0) + (own[type]?.count ?? 0) >= count
    );
  reconcileRows(
    list,
    offered
      .map(recipe => tuple(recipe, getRecipe(recipe)))
      .toSorted(([, a], [, b]) => Number(isReady(b)) - Number(isReady(a))),
    "No recipes",
    (_recipe, { inputs, outputs: [output] }) =>
      toElement(
        `<li class="item recipe">
          <div class="item-body">
            <button type="button" class="choose">
              <span class="made">${
                output != null
                  ? amountOf(output)
                  : `<span class="label">Build ${built}</span>`
              }</span>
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
      if (output != null) paintItemIcon(row, output.type);
      const button = getElement<HTMLButtonElement>(".choose", row);
      button.setAttribute("aria-pressed", `${chosen === recipe}`);
      button.disabled =
        working.type === "crafting" || result != null || dismantling;

      for (const input of inputs) {
        const chip = getElement<HTMLButtonElement>(
          `.chip[data-item="${input.type}"]`,
          row
        );
        paintItemIcon(chip, input.type);
        const inside = held[input.type]?.count ?? 0;
        // A site is built just the once, so only wants what it still lacks.
        const wanted =
          result == null
            ? input.count
            : working.type === "crafting"
              ? 0
              : Math.max(0, input.count - inside);
        const missing = Math.max(0, wanted - (own[input.type]?.count ?? 0));
        setText(getElement(".count", chip), `${wanted}x`);
        chip.dataset["count"] = `${wanted}`;
        chip.classList.toggle("met", inside >= input.count);
        chip.disabled = wanted === 0 || missing > 0 || dismantling;
        const label = localisation.items[input.type];
        const tip =
          wanted === 0
            ? `Enough ${label}`
            : missing > 0
              ? `Need ${missing} more ${label}`
              : `Move ${wanted} ${label} in`;
        chip.dataset["tip"] =
          `${tip}. The ${localisation.entities[type]} holds ${inside}`;
      }
    }
  );
};

// Sends the recipe chosen, materials moved in, and the ending of work.
const setupRecipes = (state: State): void => {
  const { dialog, send } = state;
  const { list, end } = getRecipeElements();

  // The player goes to the processor, and changes it once there.
  const sendAction = (processor: EntityId, action: ProcessAction) => {
    if (state.playerId == null) return;
    send({
      type: "taskAction",
      id: state.playerId,
      action: {
        type: "add",
        index: 0,
        tasks: [{ type: "workProcess", processor, action }],
      },
    });
  };

  addListener(list, "click", ({ target }) => {
    const processor = dialog.value?.entityId;
    const button =
      target instanceof Element
        ? target.closest<HTMLButtonElement>("button:enabled")
        : null;
    if (processor == null || button == null) return;

    // A chip names its item; the rest of a recipe chooses it.
    const itemType = itemTypes.find(type => type === button.dataset["item"]);
    const { playerId } = state;
    if (itemType == null) {
      const key = button.closest("li")?.dataset["key"];
      const plant = plantTypes.find(type => type === key);
      const recipe = Object.values(getWorldConfig().processing.processors)
        .flatMap(({ recipes }) => recipes)
        .find(id => `${id}` === key);
      if (plant != null) sendAction(processor, { type: "sow", plant });
      else if (recipe != null) {
        sendAction(processor, { type: "choose", recipe });
      }
    } else if (playerId != null) {
      const count = Number(button.dataset["count"]);
      send({
        type: "taskAction",
        id: playerId,
        action: {
          type: "add",
          index: 0,
          tasks: [
            {
              type: "transferInventory",
              targetId: processor,
              direction: "give",
              items: [{ type: itemType, count }],
            },
          ],
        },
      });
    }
  });

  addListener(end, "click", () => {
    const processor = dialog.value?.entityId;
    if (processor != null) sendAction(processor, { type: "end" });
  });
};

// What a processor can make, and which of it is chosen.
export const recipesTab: DialogTab = {
  id: "recipes",
  label: "Recipes",
  html: `<ul></ul>
    <div class="recipe-controls">
      <progress max="1" value="0" class="idle"></progress>
      <button type="button" class="end-process">Clear</button>
    </div>`,
  render: renderRecipes,
  setup: setupRecipes,
};

export const pileDialog: DialogConfig = { tabs: [recipesTab, inventoryTab] };
