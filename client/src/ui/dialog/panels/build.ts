import {
  buildingTypes,
  getWorldConfig,
  termsOf,
  type EntityId,
  type Inventory,
  type World,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { mapFilter } from "niall-utils/functional";
import { addListener, getElement, toElement } from "niall-utils/ui";

import { getClientConfig } from "../../../config/index.ts";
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
 * The buildings which can be built, if the tool for it is held, each with what
 * its site is given to raise it.
 */
const buildableWith = (held: Inventory["items"]) => {
  const { placing } = getWorldConfig();
  return (held[placing.tool]?.count ?? 0) >= 1
    ? mapFilter(buildingTypes, type => {
        const terms = termsOf({ domain: "entity", type });
        // The tool is held rather than used up, so it isn't a cost.
        return terms != null
          ? tuple(
              type,
              terms.needs.filter(({ count }) => count > 0)
            )
          : null;
      })
    : [];
};

// Every building the player can build, with what each takes.
const renderBuildings = (
  world: World,
  _id: EntityId,
  playerId: EntityId | undefined
) => {
  const { tab, list } = getBuildElements();
  const held = heldBy(world, playerId);
  const buildings = buildableWith(held);
  const { placing } = getWorldConfig();
  const { localisation } = getClientConfig();
  // The tab is prefixed by the tool which builds.
  if (buildings.length > 0) paintItemIcon(tab, placing.tool);

  const { entities } = localisation;
  reconcileRows(
    list,
    buildings,
    "Nothing to build",
    (type, costs) =>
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
    (row, _type, costs) => {
      // The row is tinted by the tool, which its first icon shows.
      paintItemIcon(row, placing.tool);
      let affordable = true;
      for (const input of costs) {
        const chip = getElement(`.chip[data-item="${input.type}"]`, row);
        paintItemIcon(chip, input.type);
        const met = (held[input.type]?.count ?? 0) >= input.count;
        chip.classList.toggle("met", met);
        affordable &&= met;
      }
      // Not placeable until everything it takes is held.
      getElement<HTMLButtonElement>(".choose", row).disabled = !affordable;
    }
  );
};

// Has the player pick where a clicked building goes.
const setupBuildings = (state: State): void => {
  addListener(getBuildElements().list, "click", ({ target }) => {
    const { playerId, world } = state;
    if (playerId == null) return;

    const button =
      target instanceof Element
        ? target.closest<HTMLButtonElement>("button:enabled")
        : null;
    const key = button?.closest("li")?.dataset["key"];
    const building = buildableWith(heldBy(world, playerId)).find(
      ([type]) => type === key
    )?.[0];
    if (building == null) return;

    state.picking.setValue({
      type: "place",
      kind: { domain: "entity", type: building },
      entityId: playerId,
    });
    // Out of the way, to show the world to place it in.
    getElement<HTMLDialogElement>("#dialog").close();
  });
};

/**
 * What the player can build, once holding the tool for it: each building by
 * name, with what it takes as chips beneath. A click picks where to put it.
 */
export const buildTab: DialogTab = {
  id: "build",
  label: '<span class="icon"></span>Build',
  html: "<ul></ul>",
  visible: (world, _id, playerId) =>
    buildableWith(heldBy(world, playerId)).length > 0,
  render: renderBuildings,
  setup: setupBuildings,
};
