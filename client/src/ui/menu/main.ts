import { addListener } from "niall-utils/ui";

import { showScreen } from "../screen.ts";
import { setupJoin } from "./join.ts";
import type { GameChoice } from "./types.ts";
import { setupWorlds } from "./worlds.ts";

// Shows the main menu.
export const showMenu = (): void => {
  showScreen("menu");
};

// Sends what is chosen in the menu to `play`.
export const setupMenu = (
  play: (choice: GameChoice) => void,
  newSeed: () => string
): void => {
  // Only those of whole screens, which lead here.
  for (const back of document.querySelectorAll<HTMLElement>(
    ".menu > header > .back"
  )) {
    addListener(back, "click", showMenu);
  }
  setupWorlds(play, newSeed);
  setupJoin(play);
};
