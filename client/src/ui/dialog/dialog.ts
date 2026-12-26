import type { EntityId, World } from "@colony-builder/shared";
import { addListener, getElement, toElement } from "niall-utils/ui";

import type { State } from "../../state.ts";
import type { Stateful } from "../types.ts";
import { dialogs } from "./dialogs.ts";

// One tab of a dialog: how it looks, what it shows and what it sends.
export interface DialogTab {
  // Names its section and its button.
  id: string;
  label: string;
  // The markup of its section.
  html: string;
  // Whether it is visible at present, which it always is if left out.
  visible?: (
    world: World,
    entityId: EntityId,
    playerId: EntityId | undefined
  ) => boolean;
  /**
   * Brings what it shows up to date with the entity and the player, at `now` on
   * the server's clock.
   */
  render: (
    world: World,
    entityId: EntityId,
    playerId: EntityId | undefined,
    now: number
  ) => void;
  // Sends what is done in it, once the dialog is built.
  setup?: (state: State) => void;
}

// What a type of dialog is made of.
export interface DialogConfig {
  // In the order they are offered, the first being the one opened on.
  tabs: readonly [DialogTab, ...DialogTab[]];
  // Whatever else the dialog needs, such as a way to open it with `open`.
  setup?: (state: State, open: (dialog: Dialog) => void) => void;
}

// What the dialog is showing.
export interface Dialog {
  type: keyof typeof dialogs;
  entityId: EntityId;
}

// Every tab of every dialog, each once: dialogs share them.
const allTabs = (): DialogTab[] => [
  ...new Map(
    Object.values<DialogConfig>(dialogs)
      .flatMap(({ tabs }) => tabs)
      .map(tab => [tab.id, tab])
  ).values(),
];

const tabButtons = (element: Element) =>
  element.querySelectorAll<HTMLElement>('[role="tab"]');

// Shows the tab's section, and marks its button as the selected one.
const selectTab = (element: Element, tab: string | undefined): void => {
  for (const button of tabButtons(element)) {
    button.setAttribute("aria-selected", `${button.dataset["tab"] === tab}`);
  }
  for (const section of element.querySelectorAll<HTMLElement>(
    "section[data-tab]"
  )) {
    section.hidden = section.dataset["tab"] !== tab;
  }
};

// Fills the page's dialog with a button and a section for each tab.
export const buildDialog = (): void => {
  const element = getElement<HTMLDialogElement>("#dialog");
  const buttons = getElement(".tabs", element);
  const actions = getElement(".dialog-actions", element);
  for (const { id, label, html } of allTabs()) {
    buttons.append(
      toElement(
        `<button type="button" role="tab" data-tab="${id}">${label}</button>`
      )
    );
    actions.before(
      toElement(`<section role="tabpanel" data-tab="${id}">${html}</section>`)
    );
  }
};

/**
 * Shows the tabs of the open dialog which are visible, and moves to the first
 * of them if the one showing no longer is.
 */
export const updateTabs = (
  { type, entityId }: Dialog,
  world: World,
  playerId: EntityId | undefined
): void => {
  const element = getElement<HTMLDialogElement>("#dialog");
  const { tabs } = dialogs[type];
  const shown = tabs.filter(
    ({ visible }) => visible?.(world, entityId, playerId) !== false
  );
  for (const { id } of tabs) {
    getElement(`[role="tab"][data-tab="${id}"]`, element).hidden = !shown.some(
      tab => tab.id === id
    );
  }

  const selected = element.querySelector<HTMLElement>(
    '[role="tab"][aria-selected="true"]'
  );
  if (selected?.hidden === true) selectTab(element, shown[0]?.id);
};

// Opens the dialog on the first tab for its type, with a cleared search.
export const openDialog = (
  dialog: Stateful<Dialog | null>,
  next: Dialog
): void => {
  const element = getElement<HTMLDialogElement>("#dialog");
  const tabs: (string | undefined)[] = dialogs[next.type].tabs.map(
    ({ id }) => id
  );
  dialog.setValue(next);
  for (const button of tabButtons(element)) {
    button.hidden = !tabs.includes(button.dataset["tab"]);
  }
  // In the order the dialog gives them, whichever dialog built them first.
  const buttons = getElement(".tabs", element);
  for (const tab of tabs) {
    buttons.append(getElement(`[role="tab"][data-tab="${tab}"]`, buttons));
  }
  selectTab(element, tabs[0]);
  for (const search of element.querySelectorAll<HTMLInputElement>(".search")) {
    search.value = "";
  }
  element.showModal();
};

// Closes the dialog and empties its lists, whose rows are only good for one world.
export const resetDialog = (): void => {
  const element = getElement<HTMLDialogElement>("#dialog");
  element.close();
  for (const row of element.querySelectorAll("li")) row.remove();
};

/**
 * Switches tabs on a click on one, closes the dialog on a click on its
 * backdrop, and forgets it once closed. Sets up every tab and dialog.
 */
export const setupDialog = (state: State): void => {
  const element = getElement<HTMLDialogElement>("#dialog");
  for (const button of tabButtons(element)) {
    addListener(button, "click", () => {
      selectTab(element, button.dataset["tab"]);
    });
  }
  addListener(element, "click", evt => {
    if (evt.target === element) element.close();
  });
  addListener(element, "close", () => {
    state.dialog.setValue(null);
  });

  const open = (next: Dialog) => {
    openDialog(state.dialog, next);
  };
  for (const { setup } of allTabs()) setup?.(state);
  for (const { setup } of Object.values(dialogs)) setup?.(state, open);
};
