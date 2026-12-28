import { raise } from "niall-utils/core";
import { addListener, getElement } from "niall-utils/ui";

// The settings which are the player's own, so can be changed in a game.
const OWN_SETTINGS = [
  "initial-zoom",
  "min-zoom",
  "max-zoom",
  "controls-heading",
  "controls",
];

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
  addListener(getElement("#game-menu-btn"), "click", () => {
    getElement("#game-settings").append(...OWN_SETTINGS.map(itemOf));
    dialog.showModal();
  });
  addListener(dialog, "change", onChange);
  addListener(dialog, "close", () => {
    getElement("#settings").append(...OWN_SETTINGS.map(itemOf));
  });
};
