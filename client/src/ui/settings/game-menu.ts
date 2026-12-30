import { raise } from "niall-utils/core";
import { addListener, getElement } from "niall-utils/ui";

const ZOOM_SETTINGS = ["initial-zoom", "min-zoom", "max-zoom"];

// The settings which are the player's own, in the order their screen has them.
const OWN_SETTINGS = [...ZOOM_SETTINGS, "controls-heading", "controls"];

// The part of the settings form which holds the field named `id`.
const itemOf = (id: string): Element =>
  getElement(`#${id}`).closest(".config-item") ??
  raise(new Error(`There is no setting "${id}"`));

/**
 * Sets up the menu opened over a game. It borrows the player's own settings
 * from their screen for as long as it is open, calling `onChange` after each
 * change made there.
 */
export const setupGameMenu = (onChange: () => void): void => {
  const dialog = getElement<HTMLDialogElement>("#game-menu");

  // The pages opened from the root, the one shown last.
  let stack: string[] = [];
  const showTop = () => {
    const top = stack.at(-1) ?? "root";
    for (const page of dialog.querySelectorAll<HTMLElement>("[data-page]")) {
      page.hidden = page.dataset["page"] !== top;
    }
  };
  addListener(dialog, "click", ({ target }) => {
    if (!(target instanceof Element)) return;
    const button = target.closest<HTMLElement>("[data-to], .back");
    if (button == null) return;
    const to = button.dataset["to"];
    if (to != null) stack.push(to);
    else stack.pop();
    showTop();
  });

  addListener(getElement("#game-menu-btn"), "click", () => {
    getElement("#game-settings").append(...ZOOM_SETTINGS.map(itemOf));
    getElement("#game-controls").append(itemOf("controls"));
    stack = [];
    showTop();
    dialog.showModal();
  });
  addListener(dialog, "change", onChange);
  addListener(dialog, "close", () => {
    getElement("#settings").append(...OWN_SETTINGS.map(itemOf));
  });
};
