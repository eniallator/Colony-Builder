import { getElement } from "niall-utils/ui";

/** The sections of `main` in index.html, each a screen of its own. */
export type Screen = "loading" | "game" | "disconnected";

/** Shows one screen, which hides the rest. */
export const showScreen = (screen: Screen): void => {
  getElement("main").dataset["screen"] = screen;
};
