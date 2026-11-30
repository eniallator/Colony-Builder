import type { EntityId } from "@colony-builder/shared";
import { addListener, getElement, toElement } from "niall-utils/ui";

import type { Stateful } from "./types.ts";

/** The tabs each type of dialog has, starting with the one it opens on. */
const DIALOG_TABS = {
  inventory: ["inventory"],
  robot: ["tasks", "inventory"],
} satisfies Record<string, [string, ...string[]]>;

/** What the dialog is showing. */
export interface Dialog {
  type: keyof typeof DIALOG_TABS;
  entityId: EntityId;
}

const tabButtons = (element: Element) =>
  element.querySelectorAll<HTMLElement>('[role="tab"]');

/** Shows the tab's section, and marks its button as the selected one. */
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

/** Opens the dialog on the first tab for its type, with a cleared search. */
export const openDialog = (
  dialog: Stateful<Dialog | null>,
  next: Dialog
): void => {
  const element = getElement<HTMLDialogElement>("#dialog");
  const tabs: (string | undefined)[] = DIALOG_TABS[next.type];
  dialog.setValue(next);
  for (const button of tabButtons(element)) {
    button.hidden = !tabs.includes(button.dataset["tab"]);
  }
  selectTab(element, tabs[0]);
  getElement<HTMLInputElement>(".search", element).value = "";
  element.showModal();
};

/**
 * Switches tabs on a click on one, closes the dialog on a click on its
 * backdrop, and forgets it once closed.
 */
export const setupDialog = (dialog: Stateful<Dialog | null>): void => {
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
    dialog.setValue(null);
  });
};

/** Sets the text only when it differs, leaving the DOM alone otherwise. */
export const setText = (element: Element, text: string): void => {
  if (element.textContent !== text) element.textContent = text;
};

/**
 * Makes the list's rows match `entries`, in order, with a row saying
 * `emptyText` when there are none. Rows are told apart by `data-key`, so those
 * which stay are updated and moved rather than rebuilt.
 */
export const reconcileRows = <K extends string | number, V>(
  list: HTMLElement,
  entries: [key: K, value: V][],
  emptyText: string,
  createRow: (key: K, value: V) => HTMLElement,
  updateRow: (row: HTMLElement, key: K, value: V) => void
): void => {
  const rows = new Map(
    [...list.querySelectorAll<HTMLElement>("li[data-key]")].map(row => [
      row.dataset["key"],
      row,
    ])
  );
  const keys = new Set<string | undefined>(entries.map(([key]) => `${key}`));
  for (const [key, row] of rows) {
    if (!keys.has(key)) row.remove();
  }

  for (const [i, [key, value]] of entries.entries()) {
    const row = rows.get(`${key}`) ?? createRow(key, value);
    row.dataset["key"] = `${key}`;
    updateRow(row, key, value);
    if (list.children[i] !== row) {
      list.insertBefore(row, list.children[i] ?? null);
    }
  }

  const empty = list.querySelector("li.empty");
  if (entries.length > 0) empty?.remove();
  else if (empty != null) setText(empty, emptyText);
  else list.append(toElement(`<li class="empty">${emptyText}</li>`));
};
