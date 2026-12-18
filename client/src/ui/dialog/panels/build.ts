import {
  buildingOf,
  getDataConfig,
  getRecipe,
  type EntityId,
  type Inventory,
  type World,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { addListener, getElement, toElement } from "niall-utils/ui";

import type { State } from "../../../state.ts";
import { amountOf, paintItemIcon } from "../../widgets/item.ts";
import { reconcileRows } from "../../widgets/rows.ts";
import type { DialogTab } from "../dialog.ts";

const getBuildElements = () => ({
  tab: getElement('#dialog [role="tab"][data-tab="build"]'),
  list: getElement<HTMLUListElement>('#dialog section[data-tab="build"] ul'),
});

const heldBy = (world: World, playerId: EntityId | undefined) =>
  (playerId != null
    ? world.entities.optGet(playerId, "inventory")?.items
    : undefined) ?? {};

/**
 * The buildings which what is held founds, each with the item which does, and
 * what its site is given to raise it.
 */
const buildingsFoundedBy = (held: Inventory["items"]) => {
  const { placing, processing } = getDataConfig();
  return [...processing.construction].flatMap(([type, { recipe }]) =>
    [...placing.placeables].flatMap(([itemType, placeable]) =>
      buildingOf(placeable) === type &&
      (held[itemType]?.count ?? 0) >= placeable.cost
        ? [tuple(type, { itemType, costs: getRecipe(recipe).inputs })]
        : []
    )
  );
};

/** Every building the player can found, by the item which founds it. */
const renderBuildings = (
  world: World,
  _id: EntityId,
  playerId: EntityId | undefined
) => {
  const { tab, list } = getBuildElements();
  const held = heldBy(world, playerId);
  const buildings = buildingsFoundedBy(held);
  const [first] = buildings;
  // The tab is prefixed by the item which founds a building.
  if (first != null) paintItemIcon(tab, first[1].itemType);

  const { entities } = getDataConfig().localisation;
  reconcileRows(
    list,
    buildings,
    "Nothing to build",
    (type, { costs }) =>
      toElement(
        `<li class="item recipe building">
          <div class="item-body">
            <button type="button" class="choose" data-tip="Place ${entities[type]}">
              <span class="made">
                <span class="icon"></span>
                <span class="label">${entities[type]}</span>
              </span>
            </button>
            <span class="chips">${costs
              .map(
                input =>
                  `<span class="chip" data-item="${input.type}">${amountOf(input)}</span>`
              )
              .join("")}</span>
          </div>
        </li>`
      ),
    (row, _type, { itemType, costs }) => {
      // The row is tinted by the item which founds it, which its first icon shows.
      paintItemIcon(row, itemType);
      for (const input of costs) {
        const chip = getElement(`.chip[data-item="${input.type}"]`, row);
        paintItemIcon(chip, input.type);
        chip.classList.toggle(
          "met",
          (held[input.type]?.count ?? 0) >= input.count
        );
      }
    }
  );
};

/** Has the player pick where a clicked building goes. */
const setupBuildings = (state: State): void => {
  addListener(getBuildElements().list, "click", ({ target }) => {
    const { playerId, world } = state;
    if (playerId == null) return;

    const button =
      target instanceof Element
        ? target.closest<HTMLButtonElement>("button:enabled")
        : null;
    const key = button?.closest("li")?.dataset["key"];
    const founded = buildingsFoundedBy(heldBy(world, playerId)).find(
      ([type]) => type === key
    );
    if (founded == null) return;

    const [, { itemType }] = founded;
    state.picking.setValue({ type: "placeItem", itemType, entityId: playerId });
    // Out of the way, to show the world to place it in.
    getElement<HTMLDialogElement>("#dialog").close();
  });
};

/**
 * What the player can build, once holding an item which founds a building: each
 * by name, with what it takes as chips beneath. A click picks where to put it.
 */
export const buildTab: DialogTab = {
  id: "build",
  label: '<span class="icon"></span>Build',
  html: "<ul></ul>",
  visible: (world, _id, playerId) =>
    buildingsFoundedBy(heldBy(world, playerId)).length > 0,
  render: renderBuildings,
  setup: setupBuildings,
};
